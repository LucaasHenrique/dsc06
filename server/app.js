import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';

import {
  PUBLIC_DIR,
  THUMBS_DIR,
  DISPLAY_DIR,
  ZOOM_DIR,
  PLAY_DIR,
  ORIGINALS_DIR,
  MAX_FILES_PER_REQUEST,
  MAX_CONCURRENT_UPLOADS,
  RATE_LIMIT_API,
  RATE_LIMIT_LOGIN,
  RATE_LIMIT_UPLOAD,
  RATE_LIMIT_WRITE,
  RATE_LIMIT_MEDIA,
  HSTS_ENABLED,
} from './config.js';
import {
  verifyCredentials,
  createSessionToken,
  sessionCookie,
  requireAuth,
  isAuthenticated,
  getAdminUsername,
  parseCookies,
  TWO_FACTOR_COOKIE,
  createTwoFactorChallenge,
  verifyTwoFactorChallenge,
  twoFactorCookie,
  startTwoFactorSetup,
  confirmTwoFactor,
  disableTwoFactor,
  verifySecondFactor,
  twoFactorEnabled,
  getTwoFactorStatus,
  hasPendingTwoFactor,
} from './auth.js';
import { upload, UploadError } from './upload.js';
import { getUploadCapacityBytes } from './storage.js';
import { recordVisit, getAnalytics, clearAnalytics } from './analytics.js';
import {
  ingestFile,
  listMedia,
  getMedia,
  listAlbums,
  listDateGroups,
  createAlbum,
  deleteAlbum,
  albumExists,
  listRolls,
  getStats,
  deleteMedia,
  listNotes,
  listNoteLinks,
  createNote,
  updateNote,
  deleteNote,
} from './media.js';

function sameOrigin(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();

  if (req.headers['sec-fetch-site'] === 'cross-site') {
    return res.status(403).json({ error: 'origem inválida' });
  }

  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    if (new URL(origin).host !== req.headers.host) {
      return res.status(403).json({ error: 'origem inválida' });
    }
  } catch {
    return res.status(403).json({ error: 'origem inválida' });
  }
  next();
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function parseMediaId(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    const error = new Error('mídia inválida');
    error.status = 400;
    throw error;
  }
  return id;
}

function queryAlbumId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: RATE_LIMIT_API,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'muitas requisições. tente novamente em instantes.' },
  });

  const mediaLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: RATE_LIMIT_MEDIA,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'muitas requisições de mídia. aguarde.' },
  });

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: RATE_LIMIT_LOGIN,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: 'muitas tentativas. tente novamente mais tarde.' },
  });

  const uploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: RATE_LIMIT_UPLOAD,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'limite de envios por hora atingido.' },
  });

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: RATE_LIMIT_WRITE,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'muitas alterações. aguarde um pouco.' },
  });

  let uploadsInFlight = 0;
  function uploadConcurrency(_req, res, next) {
    if (uploadsInFlight >= MAX_CONCURRENT_UPLOADS) {
      return res
        .status(429)
        .json({ error: 'já existe um envio em processamento; aguarde.' });
    }

    uploadsInFlight += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      uploadsInFlight -= 1;
    };
    res.once('finish', release);
    res.once('close', release);
    next();
  }

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (HSTS_ENABLED) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    );
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(sameOrigin);

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.post('/api/login', loginLimiter, (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'informe usuário e senha' });
    }
    const account = verifyCredentials(username, password);
    if (!account) {
      return res.status(401).json({ error: 'credenciais inválidas' });
    }

    if (twoFactorEnabled()) {
      res.setHeader('Set-Cookie', twoFactorCookie(createTwoFactorChallenge()));
      return res.json({ twoFactorRequired: true, username: account.username });
    }

    res.setHeader('Set-Cookie', sessionCookie(createSessionToken()));
    res.json({ ok: true, username: account.username });
  });

  app.post('/api/login/2fa', loginLimiter, async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie || '');
      if (!twoFactorEnabled() || !verifyTwoFactorChallenge(cookies[TWO_FACTOR_COOKIE])) {
        return res.status(401).json({ error: 'sessão de verificação expirada' });
      }

      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      if (!code) {
        return res.status(400).json({ error: 'informe o código' });
      }

      const result = await verifySecondFactor(code);
      if (!result.ok) {
        return res.status(401).json({ error: 'código inválido' });
      }

      res.append('Set-Cookie', sessionCookie(createSessionToken()));
      res.append('Set-Cookie', twoFactorCookie('', { clear: true }));
      res.json({ ok: true, username: getAdminUsername() });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/logout', writeLimiter, (_req, res) => {
    res.append('Set-Cookie', sessionCookie('', { clear: true }));
    res.append('Set-Cookie', twoFactorCookie('', { clear: true }));
    res.json({ ok: true });
  });

  app.get('/api/session', apiLimiter, (req, res) => {
    const authenticated = isAuthenticated(req);
    const twoFactorPending = !authenticated && hasPendingTwoFactor(req);
    res.json({
      authenticated,
      username: authenticated ? getAdminUsername() : null,
      twoFactorPending,
    });
  });

  app.get('/api/2fa/status', requireAuth, apiLimiter, (_req, res) => {
    res.json(getTwoFactorStatus());
  });

  app.post('/api/2fa/setup', writeLimiter, requireAuth, async (_req, res, next) => {
    try {
      const { secret, otpauth } = startTwoFactorSetup();
      const qr = await QRCode.toDataURL(otpauth, {
        margin: 1,
        width: 240,
        errorCorrectionLevel: 'M',
      });
      res.json({ secret, otpauth, qr });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/2fa/enable', writeLimiter, requireAuth, async (req, res, next) => {
    try {
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const recoveryCodes = await confirmTwoFactor(code);
      res.json({ ok: true, recoveryCodes });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/2fa/disable', writeLimiter, requireAuth, async (req, res, next) => {
    try {
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

      if (!verifyCredentials(getAdminUsername(), password)) {
        return res.status(401).json({ error: 'senha inválida' });
      }

      const result = await verifySecondFactor(code);
      if (!result.ok) {
        return res.status(401).json({ error: 'código inválido' });
      }

      disableTwoFactor();
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/media', apiLimiter, (req, res) => {
    const { album, month, limit, cursor } = req.query;
    const pageSize = limit === undefined ? null : Number(limit);
    if (limit !== undefined && (
      typeof limit !== 'string' || !/^\d+$/.test(limit) || pageSize < 1 || pageSize > 100
    )) {
      return res.status(400).json({ error: 'limite inválido (1 a 100)' });
    }
    if (cursor !== undefined && pageSize === null) {
      return res.status(400).json({ error: 'informe o limite para usar o cursor' });
    }
    if (month !== undefined && (
      typeof month !== 'string' || !/^(?:\d{4}-(?:0[1-9]|1[0-2])|sem_data)$/.test(month)
    )) {
      return res.status(400).json({ error: 'mês inválido' });
    }
    res.json(
      listMedia({
        roll: cleanText(req.query.roll, 80),
        type: req.query.type === 'photo' || req.query.type === 'video' ? req.query.type : null,
        albumId: queryAlbumId(album),
        month,
        limit: pageSize,
        cursor,
      })
    );
  });

  app.get('/api/media/:id', apiLimiter, (req, res) => {
    const item = getMedia(parseMediaId(req.params.id));
    if (!item) return res.status(404).json({ error: 'item não encontrado' });
    res.json(item);
  });

  app.get('/api/albums', apiLimiter, (_req, res) => {
    res.json(listAlbums());
  });

  app.get('/api/date-groups', apiLimiter, (req, res) => {
    res.json(listDateGroups({ albumId: queryAlbumId(req.query.album) }));
  });

  app.post('/api/albums', writeLimiter, requireAuth, (req, res, next) => {
    try {
      res.status(201).json(
        createAlbum(cleanText(req.body?.name, 80))
      );
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/albums/:id', writeLimiter, requireAuth, (req, res) => {
    const removed = deleteAlbum(Number(req.params.id));
    if (!removed) return res.status(404).json({ error: 'álbum não encontrado' });
    res.json({ ok: true });
  });

  app.get('/api/rolls', apiLimiter, (_req, res) => {
    res.json(listRolls());
  });

  app.get('/api/stats', apiLimiter, async (_req, res) => {
    const storageCapacityBytes = await getUploadCapacityBytes();
    res.json({ ...getStats(), storageCapacityBytes });
  });

  app.get('/api/analytics', requireAuth, apiLimiter, (_req, res) => {
    res.json(getAnalytics());
  });

  app.delete('/api/analytics', writeLimiter, requireAuth, (_req, res) => {
    clearAnalytics();
    res.json({ ok: true });
  });

  app.get('/api/notes', apiLimiter, (req, res) => {
    res.json(req.query.summary === '1' ? listNoteLinks() : listNotes());
  });

  app.post('/api/notes', writeLimiter, requireAuth, (req, res, next) => {
    try {
      const title = cleanText(req.body?.title, 120);
      const body = cleanText(req.body?.body, 20000);
      const mediaId = parseMediaId(req.body?.mediaId);
      if (!title) {
        return res.status(400).json({ error: 'informe um título' });
      }
      res.status(201).json(createNote({ title, body: body || '', mediaId }));
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/notes/:id', writeLimiter, requireAuth, (req, res, next) => {
    try {
      const body = req.body || {};
      const payload = {};

      if (Object.prototype.hasOwnProperty.call(body, 'mediaId')) {
        payload.mediaId = parseMediaId(body.mediaId);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'title')) {
        const title = cleanText(body.title, 120);
        if (!title) {
          return res.status(400).json({ error: 'informe um título' });
        }
        payload.title = title;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'body')) {
        payload.body = cleanText(body.body, 20000) || '';
      }

      res.json(updateNote(Number(req.params.id), payload));
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/notes/:id', writeLimiter, requireAuth, (req, res) => {
    const removed = deleteNote(Number(req.params.id));
    if (!removed) return res.status(404).json({ error: 'nota não encontrada' });
    res.json({ ok: true });
  });

  app.post(
    '/api/media',
    uploadLimiter,
    requireAuth,
    uploadConcurrency,
    upload.array('files', MAX_FILES_PER_REQUEST),
    async (req, res) => {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: 'nenhum arquivo enviado' });
      }

      const roll = cleanText(req.body?.roll, 80);
      const caption = cleanText(req.body?.caption, 300);
      const title = cleanText(req.body?.title, 120);
      const albumRaw = Number(req.body?.album);
      const albumId = Number.isInteger(albumRaw) && albumRaw > 0 ? albumRaw : null;

      if (albumId && !albumExists(albumId)) {
        await Promise.all(files.map((file) => fsp.unlink(file.path).catch(() => {})));
        return res.status(400).json({ error: 'álbum inválido' });
      }

      const uploaded = [];
      const duplicates = [];
      const errors = [];

      for (const file of files) {
        try {
          const result = await ingestFile(file, { roll, caption, title, albumId });
          if (result.duplicate) duplicates.push(result.media);
          else uploaded.push(result.media);
        } catch (error) {
          errors.push({ file: file.originalname, error: error.message });
          await fsp.unlink(file.path).catch(() => {});
        }
      }

      res.status(201).json({ uploaded, duplicates, errors });
    }
  );

  app.delete('/api/media/:id', writeLimiter, requireAuth, async (req, res) => {
    const removed = await deleteMedia(Number(req.params.id));
    if (!removed) return res.status(404).json({ error: 'item não encontrado' });
    res.json({ ok: true });
  });

  app.use('/media', mediaLimiter);

  app.use('/media/thumb', express.static(THUMBS_DIR, { maxAge: '30d', immutable: true }));
  app.use('/media/display', express.static(DISPLAY_DIR, { maxAge: '30d', immutable: true }));
  app.use('/media/zoom', express.static(ZOOM_DIR, { maxAge: '30d', immutable: true }));
  app.use('/media/play', express.static(PLAY_DIR, { maxAge: '30d', immutable: true }));
  app.use('/media/original', requireAuth, express.static(ORIGINALS_DIR, { maxAge: '1d' }));

  app.use((req, _res, next) => {
    if (
      req.method === 'GET' &&
      !req.path.startsWith('/api') &&
      !req.path.startsWith('/media') &&
      !req.path.startsWith('/admin') &&
      !isAuthenticated(req) &&
      (req.path === '/' || req.path.endsWith('.html'))
    ) {
      recordVisit(req);
    }
    next();
  });

  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
  });

  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'arquivo maior que o limite permitido' });
      }
      if (error.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: 'envie menos arquivos por vez' });
      }
      return res.status(400).json({ error: error.message });
    }
    if (error instanceof UploadError) {
      return res.status(error.status || 400).json({ error: error.message });
    }
    if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error(error);
    res.status(500).json({ error: 'erro interno' });
  });

  return app;
}
