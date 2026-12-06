import crypto from 'node:crypto';
import fs from 'node:fs';
import { generateSecret, generateURI, verify as verifyTotp } from 'otplib';
import { db } from './db.js';
import { SECRET_PATH, COOKIE_SECURE, SESSION_TTL_MS } from './config.js';

export const SESSION_COOKIE = 'dsc06_session';
export const TWO_FACTOR_COOKIE = 'dsc06_2fa';

function loadSecret() {
  if (fs.existsSync(SECRET_PATH)) {
    const value = fs.readFileSync(SECRET_PATH);
    if (value.length >= 32) return value;
  }
  const secret = crypto.randomBytes(32);
  fs.writeFileSync(SECRET_PATH, secret, { mode: 0o600 });
  return secret;
}

const SECRET = loadSecret();
const ENC_KEY = crypto.createHash('sha256').update(SECRET).digest();

function scrypt(password, salt) {
  return crypto.scryptSync(password, salt, 64);
}

function encryptSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

function decryptSecret(value) {
  const [version, iv, tag, encrypted] = String(value).split('.');
  if (version !== 'v1') throw new Error('segredo 2fa inválido');

  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    ENC_KEY,
    Buffer.from(iv, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

function getAdminRow() {
  return db.prepare('SELECT * FROM admin WHERE id = 1').get();
}

function hashRecoveryCode(code) {
  return crypto
    .createHash('sha256')
    .update(String(code || '').trim().toLowerCase())
    .digest('hex');
}

function generateRecoveryCodes(count = 8) {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(6).toString('hex')
  );
}

function consumeRecoveryCode(code) {
  const row = getAdminRow();
  if (!row?.totp_recovery) return false;

  let hashes;
  try {
    hashes = JSON.parse(row.totp_recovery);
  } catch {
    return false;
  }
  if (!Array.isArray(hashes)) return false;

  const input = hashRecoveryCode(code);
  let index = -1;
  for (let i = 0; i < hashes.length; i += 1) {
    if (safeEqual(hashes[i], input)) {
      index = i;
      break;
    }
  }
  if (index === -1) return false;

  hashes.splice(index, 1);
  db.prepare('UPDATE admin SET totp_recovery = ? WHERE id = 1').run(
    JSON.stringify(hashes)
  );
  return true;
}

export function ensureAdmin() {
  const row = db.prepare('SELECT id FROM admin WHERE id = 1').get();
  if (row) return null;

  const username = process.env.ADMIN_USER || 'admin';
  const password = crypto.randomBytes(18).toString('base64url');
  const salt = crypto.randomBytes(16);
  const hash = scrypt(password, salt);

  db.prepare(
    'INSERT INTO admin (id, username, password_hash, salt, created_at) VALUES (1, ?, ?, ?, ?)'
  ).run(username, hash.toString('hex'), salt.toString('hex'), new Date().toISOString());

  return { username, password };
}

export function resetAdmin() {
  db.prepare('DELETE FROM admin WHERE id = 1').run();
  return ensureAdmin();
}

export function getAdminUsername() {
  const row = db.prepare('SELECT username FROM admin WHERE id = 1').get();
  return row?.username || null;
}

export function verifyCredentials(username, password) {
  const row = db.prepare('SELECT * FROM admin WHERE id = 1').get();
  if (!row) return null;

  const usernameOk = row.username === username;
  const salt = Buffer.from(row.salt, 'hex');
  const expected = Buffer.from(row.password_hash, 'hex');
  const actual = scrypt(password, salt);
  const passwordOk =
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!usernameOk || !passwordOk) return null;
  return { username: row.username };
}

export function twoFactorEnabled() {
  return Boolean(getAdminRow()?.totp_enabled);
}

export function getTwoFactorStatus() {
  return { enabled: twoFactorEnabled() };
}

export function startTwoFactorSetup() {
  const row = getAdminRow();
  if (!row) {
    const error = new Error('administrador não encontrado');
    error.status = 500;
    throw error;
  }
  if (row.totp_enabled) {
    const error = new Error('2fa já está ativado');
    error.status = 409;
    throw error;
  }

  const secret = generateSecret();
  const otpauth = generateURI({
    issuer: 'dsc06',
    label: row.username || 'admin',
    secret,
  });

  db.prepare(
    'UPDATE admin SET totp_secret = ?, totp_enabled = 0, totp_recovery = NULL, totp_last_step = NULL WHERE id = 1'
  ).run(encryptSecret(secret));

  return { secret, otpauth };
}

export async function confirmTwoFactor(code) {
  const row = getAdminRow();
  if (!row || !row.totp_secret) {
    const error = new Error('inicie a configuração do 2fa');
    error.status = 400;
    throw error;
  }
  if (row.totp_enabled) {
    const error = new Error('2fa já está ativado');
    error.status = 409;
    throw error;
  }

  const token = String(code || '').trim();
  if (!/^\d{6}$/.test(token)) {
    const error = new Error('código inválido');
    error.status = 400;
    throw error;
  }

  const secret = decryptSecret(row.totp_secret);
  const result = await verifyTotp({
    secret,
    token,
    epochTolerance: 30,
  });
  if (!result.valid) {
    const error = new Error('código inválido');
    error.status = 400;
    throw error;
  }

  const recoveryCodes = generateRecoveryCodes();
  const hashes = recoveryCodes.map(hashRecoveryCode);

  db.prepare(
    'UPDATE admin SET totp_enabled = 1, totp_recovery = ?, totp_last_step = ? WHERE id = 1'
  ).run(JSON.stringify(hashes), result.timeStep);

  return recoveryCodes;
}

export async function verifySecondFactor(code) {
  const row = getAdminRow();
  if (!row || !row.totp_enabled || !row.totp_secret) {
    return { ok: false, recovery: false };
  }

  const token = String(code || '').trim();
  if (!token) return { ok: false, recovery: false };

  if (/^\d{6}$/.test(token)) {
    const secret = decryptSecret(row.totp_secret);
    const options = { secret, token, epochTolerance: 30 };
    if (Number.isInteger(row.totp_last_step)) {
      options.afterTimeStep = row.totp_last_step;
    }

    const result = await verifyTotp(options);
    if (result.valid) {
      db.prepare('UPDATE admin SET totp_last_step = ? WHERE id = 1').run(
        result.timeStep
      );
      return { ok: true, recovery: false };
    }
  }

  if (consumeRecoveryCode(token)) {
    return { ok: true, recovery: true };
  }

  return { ok: false, recovery: false };
}

export function disableTwoFactor() {
  db.prepare(
    'UPDATE admin SET totp_secret = NULL, totp_enabled = 0, totp_recovery = NULL, totp_last_step = NULL WHERE id = 1'
  ).run();
}

const TWO_FACTOR_TTL_MS = 5 * 60 * 1000;

export function createTwoFactorChallenge() {
  const expires = Date.now() + TWO_FACTOR_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `2fa.${expires}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyTwoFactorChallenge(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;

  const [prefix, expires, nonce, signature] = parts;
  if (prefix !== '2fa') return false;

  const payload = `2fa.${expires}.${nonce}`;
  if (!safeEqual(signature, sign(payload))) return false;
  return Number(expires) > Date.now();
}

export function twoFactorCookie(token, { clear = false } = {}) {
  const value = clear ? '' : token;
  const maxAge = clear ? 0 : Math.floor(TWO_FACTOR_TTL_MS / 1000);
  const secure = COOKIE_SECURE ? '; Secure' : '';
  return `${TWO_FACTOR_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function hasPendingTwoFactor(req) {
  if (!twoFactorEnabled()) return false;
  const cookies = parseCookies(req.headers.cookie || '');
  return verifyTwoFactorChallenge(cookies[TWO_FACTOR_COOKIE]);
}

function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function createSessionToken() {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `1.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [id, expires, signature] = parts;
  const payload = `${id}.${expires}`;
  if (!safeEqual(signature, sign(payload))) return false;
  return Number(expires) > Date.now();
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      out[key] = part.slice(index + 1).trim();
    }
  }
  return out;
}

export function sessionCookie(token, { clear = false } = {}) {
  const value = clear ? '' : token;
  const maxAge = clear ? 0 : Math.floor(SESSION_TTL_MS / 1000);
  const secure = COOKIE_SECURE ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function isAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  return verifySessionToken(cookies[SESSION_COOKIE]);
}

export function requireAuth(req, res, next) {
  if (isAuthenticated(req)) return next();
  res.status(401).json({ error: 'não autenticado' });
}
