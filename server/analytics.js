import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.js';
import { DATA_DIR } from './config.js';

const SALT_PATH = path.join(DATA_DIR, 'analytics.salt');

function loadSalt() {
  try {
    const value = fs.readFileSync(SALT_PATH);
    if (value.length >= 32) return value;
  } catch {
    /* cria abaixo */
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const salt = crypto.randomBytes(32);
  fs.writeFileSync(SALT_PATH, salt, { mode: 0o600 });
  return salt;
}

const VISITOR_SALT = loadSalt();

const BOT_RE =
  /bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|whatsapp|telegram|slack|discord|skypeuripreview|preview|monitor|uptime|pingdom|headless|lighthouse|python-requests|python-urllib|curl|wget|axios|node-fetch|go-http-client|java\/|libwww|okhttp|scrapy|ahrefs|semrush/i;

function isBot(userAgent) {
  if (!userAgent) return true;
  return BOT_RE.test(userAgent);
}

function deviceType(userAgent) {
  if (/ipad|tablet|playbook|silk/i.test(userAgent)) return 'tablet';
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(userAgent)) {
    return 'mobile';
  }
  return 'desktop';
}

function visitorHash(ip, userAgent) {
  return crypto
    .createHash('sha256')
    .update(VISITOR_SALT)
    .update(String(ip || 'desconhecido'))
    .update(String(userAgent || ''))
    .digest('hex')
    .slice(0, 32);
}

function normalizePath(req) {
  const album = Number(req.query.album);
  if (Number.isInteger(album) && album > 0) return `${req.path}?album=${album}`;
  return req.path;
}

function normalizeReferrer(req) {
  const raw = req.headers.referer || req.headers.referrer;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.host === req.headers.host) return null;
    return url.hostname.slice(0, 120).toLowerCase();
  } catch {
    return null;
  }
}

const insertVisit = db.prepare(
  `INSERT INTO visits (path, referrer, visitor_hash, is_bot, device, created_at)
   VALUES (@path, @referrer, @visitor_hash, @is_bot, @device, @created_at)`
);

const lastVisit = db.prepare(
  `SELECT created_at FROM visits
    WHERE visitor_hash = ? AND path = ?
    ORDER BY id DESC LIMIT 1`
);

export function recordVisit(req) {
  const userAgent = req.headers['user-agent'] || '';
  const now = Date.now();
  const hash = visitorHash(req.ip, userAgent);
  const target = normalizePath(req);

  const previous = lastVisit.get(hash, target);
  if (previous && now - Date.parse(previous.created_at) < 15_000) return;

  insertVisit.run({
    path: target,
    referrer: normalizeReferrer(req),
    visitor_hash: hash,
    is_bot: isBot(userAgent) ? 1 : 0,
    device: deviceType(userAgent),
    created_at: new Date(now).toISOString(),
  });
}

function counts(where, params = {}) {
  return db
    .prepare(
      `SELECT COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS visitors
         FROM visits WHERE is_bot = 0 ${where}`
    )
    .get(params);
}

function dailySeries(days) {
  const rows = db
    .prepare(
      `SELECT date(created_at) AS day,
              COUNT(*) AS views,
              COUNT(DISTINCT visitor_hash) AS visitors
         FROM visits
        WHERE is_bot = 0 AND date(created_at) >= date('now', ?)
        GROUP BY day`
    )
    .all(`-${days - 1} days`);

  const byDay = new Map(rows.map((row) => [row.day, row]));
  const series = [];
  const today = new Date();

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    const row = byDay.get(key);
    series.push({
      date: key,
      views: row?.views || 0,
      visitors: row?.visitors || 0,
    });
  }

  return series;
}

export function getAnalytics() {
  const total = counts('');
  const today = counts("AND date(created_at) = date('now')");
  const last7 = counts("AND date(created_at) >= date('now', '-6 days')");
  const last30 = counts("AND date(created_at) >= date('now', '-29 days')");
  const bots = db.prepare('SELECT COUNT(*) AS count FROM visits WHERE is_bot = 1').get();

  const referrers = db
    .prepare(
      `SELECT COALESCE(referrer, 'direto') AS source, COUNT(*) AS views
         FROM visits WHERE is_bot = 0
        GROUP BY source ORDER BY views DESC LIMIT 8`
    )
    .all();

  const devices = db
    .prepare(
      `SELECT device, COUNT(*) AS views
         FROM visits WHERE is_bot = 0
        GROUP BY device ORDER BY views DESC`
    )
    .all();

  const pages = db
    .prepare(
      `SELECT path, COUNT(*) AS views
         FROM visits WHERE is_bot = 0
        GROUP BY path ORDER BY views DESC LIMIT 8`
    )
    .all();

  const recent = db
    .prepare(
      `SELECT path, referrer, device, created_at
         FROM visits WHERE is_bot = 0
        ORDER BY id DESC LIMIT 12`
    )
    .all();

  const first = db.prepare('SELECT MIN(created_at) AS at FROM visits').get();

  return {
    total,
    today,
    last7,
    last30,
    botViews: bots.count || 0,
    firstVisitAt: first?.at || null,
    daily: dailySeries(30),
    referrers,
    devices,
    pages,
    recent,
  };
}

export function clearAnalytics() {
  db.prepare('DELETE FROM visits').run();
}
