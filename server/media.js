import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import exifr from 'exifr';

import { db } from './db.js';
import { kindForName } from './formats.js';
import { probeVideo, extractPoster, makePlayable } from './video.js';
import {
  ORIGINALS_DIR,
  TMP_DIR,
  THUMBS_DIR,
  DISPLAY_DIR,
  ZOOM_DIR,
  PLAY_DIR,
} from './config.js';

const THUMB_MAX = 520;
const DISPLAY_MAX = 1800;
const ZOOM_MAX = 3000;

const EXIF_FIELDS = [
  'Make',
  'Model',
  'LensModel',
  'DateTimeOriginal',
  'CreateDate',
  'Orientation',
  'FNumber',
  'ExposureTime',
  'ISO',
  'FocalLength',
  'FocalLengthIn35mmFormat',
  'ExposureProgram',
  'Flash',
  'WhiteBalance',
];

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function isJpeg(filePath) {
  const handle = await fsp.open(filePath, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(3), 0, 3, 0);
    return bytesRead === 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  } finally {
    await handle.close();
  }
}

function toIsoDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function extractExif(raw) {
  if (!raw) return {};
  const exif = {};
  for (const key of EXIF_FIELDS) {
    if (raw[key] === undefined || raw[key] === null) continue;
    exif[key] = raw[key] instanceof Date ? raw[key].toISOString() : raw[key];
  }
  return exif;
}

const SELECT_MEDIA = `
  SELECT media.*, albums.name AS album_name, albums.slug AS album_slug,
         notes.id AS note_id, notes.slug AS note_slug,
         notes.title AS note_title, notes.body AS note_body
    FROM media
    LEFT JOIN albums ON albums.id = media.album_id
    LEFT JOIN notes ON notes.media_id = media.id
`;

function publicMedia(row) {
  let exif = {};
  if (row.exif_json) {
    try {
      exif = JSON.parse(row.exif_json);
    } catch {
      exif = {};
    }
  }

  const isVideo = row.type === 'video';
  return {
    id: row.id,
    type: row.type,
    sha256: row.sha256,
    name: row.original_name,
    ext: row.ext,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms || null,
    takenAt: row.taken_at,
    uploadedAt: row.uploaded_at,
    camera: { make: row.camera_make, model: row.camera_model },
    caption: row.caption || '',
    title: row.title || '',
    roll: row.roll || null,
    album: row.album_id
      ? { id: row.album_id, name: row.album_name || null, slug: row.album_slug || null }
      : null,
    note: row.note_id
      ? {
          id: row.note_id,
          slug: row.note_slug,
          title: row.note_title,
          body: row.note_body || '',
        }
      : null,
    exif,
    videoCodec: row.video_codec || null,
    audioCodec: row.audio_codec || null,
    hasAudio: Boolean(row.has_audio),
    urls: {
      thumb: `/media/thumb/${row.sha256}.webp`,
      display: `/media/display/${row.sha256}.webp`,
      zoom: isVideo ? null : `/media/zoom/${row.sha256}.webp`,
      play: isVideo ? `/media/play/${row.sha256}.mp4` : null,
      original: `/media/original/${row.stored_name}`,
    },
  };
}

async function writeImageDerivatives(sourcePath, sha256, { withZoom = true } = {}) {
  const meta = await sharp(sourcePath).metadata();
  const orientation = Number(meta.orientation || 1);
  let width = meta.width || null;
  let height = meta.height || null;
  if ([5, 6, 7, 8].includes(orientation)) {
    [width, height] = [height, width];
  }

  await sharp(sourcePath)
    .rotate()
    .resize({ width: THUMB_MAX, height: THUMB_MAX, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(path.join(THUMBS_DIR, `${sha256}.webp`));

  await sharp(sourcePath)
    .rotate()
    .resize({ width: DISPLAY_MAX, height: DISPLAY_MAX, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86 })
    .toFile(path.join(DISPLAY_DIR, `${sha256}.webp`));

  if (withZoom) {
    await sharp(sourcePath)
      .rotate()
      .resize({ width: ZOOM_MAX, height: ZOOM_MAX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toFile(path.join(ZOOM_DIR, `${sha256}.webp`));
  }

  return { width, height, format: meta.format };
}

const INSERT_MEDIA = db.prepare(`
  INSERT INTO media
    (sha256, type, original_name, stored_name, ext, bytes, width, height,
     duration_ms, taken_at, uploaded_at, camera_make, camera_model,
     video_codec, audio_codec, has_audio, exif_json, caption, title, roll,
     album_id)
  VALUES
    (@sha256, @type, @original_name, @stored_name, @ext, @bytes, @width, @height,
     @duration_ms, @taken_at, @uploaded_at, @camera_make, @camera_model,
     @video_codec, @audio_codec, @has_audio, @exif_json, @caption, @title, @roll,
     @album_id)
`);

async function ingestPhoto(
  file,
  originalPath,
  sha256,
  { roll, caption, title, albumId }
) {
  if (!(await isJpeg(originalPath))) {
    throw new Error('não é um JPEG válido');
  }

  const { width, height } = await writeImageDerivatives(originalPath, sha256, {
    withZoom: true,
  });

  let raw = null;
  try {
    raw = await exifr.parse(originalPath, { pick: EXIF_FIELDS });
  } catch {
    raw = null;
  }
  const exif = extractExif(raw);
  const takenAt =
    toIsoDate(raw?.DateTimeOriginal) ||
    toIsoDate(raw?.CreateDate) ||
    toIsoDate((await fsp.stat(originalPath)).mtime);

  const result = INSERT_MEDIA.run({
    sha256,
    type: 'photo',
    original_name: file.originalname,
    stored_name: path.basename(originalPath),
    ext: path.extname(originalPath).toLowerCase(),
    bytes: file.size,
    width,
    height,
    duration_ms: null,
    taken_at: takenAt,
    uploaded_at: new Date().toISOString(),
    camera_make: raw?.Make || null,
    camera_model: raw?.Model || null,
    video_codec: null,
    audio_codec: null,
    has_audio: 0,
    exif_json: JSON.stringify(exif),
    caption: caption || null,
    title: title || null,
    roll: roll || null,
    album_id: albumId || null,
  });

  return db
    .prepare(`${SELECT_MEDIA} WHERE media.id = ?`)
    .get(result.lastInsertRowid);
}

async function ingestVideo(
  file,
  originalPath,
  sha256,
  { roll, caption, title, albumId }
) {
  const probe = await probeVideo(originalPath);

  const posterTmp = path.join(TMP_DIR, `poster-${crypto.randomUUID()}.jpg`);
  let dims;
  try {
    await extractPoster(originalPath, posterTmp, probe);
    dims = await writeImageDerivatives(posterTmp, sha256, { withZoom: false });
  } finally {
    await fsp.unlink(posterTmp).catch(() => {});
  }

  await makePlayable(originalPath, path.join(PLAY_DIR, `${sha256}.mp4`), probe);

  const takenAt =
    toIsoDate(probe.creationTime) ||
    toIsoDate((await fsp.stat(originalPath)).mtime);

  const result = INSERT_MEDIA.run({
    sha256,
    type: 'video',
    original_name: file.originalname,
    stored_name: path.basename(originalPath),
    ext: path.extname(originalPath).toLowerCase(),
    bytes: file.size,
    width: dims.width,
    height: dims.height,
    duration_ms: probe.durationMs,
    taken_at: takenAt,
    uploaded_at: new Date().toISOString(),
    camera_make: null,
    camera_model: null,
    video_codec: probe.videoCodec,
    audio_codec: probe.audioCodec,
    has_audio: probe.hasAudio ? 1 : 0,
    exif_json: JSON.stringify({
      creationTime: probe.creationTime || null,
      rotation: probe.rotation || 0,
      sourceFormat: probe.formatName || null,
    }),
    caption: caption || null,
    title: title || null,
    roll: roll || null,
    album_id: albumId || null,
  });

  return db
    .prepare(`${SELECT_MEDIA} WHERE media.id = ?`)
    .get(result.lastInsertRowid);
}

async function removeFiles(sha256, storedName) {
  await Promise.all([
    fsp.unlink(path.join(ORIGINALS_DIR, storedName)).catch(() => {}),
    fsp.unlink(path.join(THUMBS_DIR, `${sha256}.webp`)).catch(() => {}),
    fsp.unlink(path.join(DISPLAY_DIR, `${sha256}.webp`)).catch(() => {}),
    fsp.unlink(path.join(ZOOM_DIR, `${sha256}.webp`)).catch(() => {}),
    fsp.unlink(path.join(PLAY_DIR, `${sha256}.mp4`)).catch(() => {}),
  ]);
}

export async function ingestFile(
  file,
  { roll = null, caption = null, title = null, albumId = null } = {}
) {
  const detected = kindForName(file.originalname);
  if (!detected) {
    await fsp.unlink(file.path).catch(() => {});
    throw new Error(`${file.originalname}: formato não suportado`);
  }

  const sha256 = await sha256File(file.path);
  const existing = db
    .prepare(`${SELECT_MEDIA} WHERE media.sha256 = ?`)
    .get(sha256);
  if (existing) {
    await fsp.unlink(file.path).catch(() => {});
    return { duplicate: true, media: publicMedia(existing) };
  }

  const storedName = `${sha256}${detected.ext}`;
  const originalPath = path.join(ORIGINALS_DIR, storedName);
  await fsp.rename(file.path, originalPath);

  try {
    const row =
      detected.kind === 'photo'
        ? await ingestPhoto(file, originalPath, sha256, { roll, caption, title, albumId })
        : await ingestVideo(file, originalPath, sha256, { roll, caption, title, albumId });
    return { duplicate: false, media: publicMedia(row) };
  } catch (error) {
    await removeFiles(sha256, storedName);
    throw error;
  }
}

const MEDIA_ORDER = 'media.taken_at DESC, media.id DESC';
const MEDIA_MONTH = "substr(COALESCE(NULLIF(media.taken_at, ''), media.uploaded_at), 1, 7)";

function decodeMediaCursor(cursor) {
  try {
    if (typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(cursor)) {
      const position = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      if (Array.isArray(position) && position.length === 2) {
        const [takenAt, id] = position;
        if ((takenAt === null || typeof takenAt === 'string') && Number.isSafeInteger(id) && id > 0) {
          return position;
        }
      }
    }
  } catch {
    // All malformed cursors return the same client error.
  }
  const error = new Error('cursor inválido');
  error.status = 400;
  throw error;
}

export function listMedia({
  roll = null, type = null, albumId = null, month = null, limit = null, cursor = null,
} = {}) {
  const clauses = [];
  const params = [];

  if (roll) {
    clauses.push('media.roll = ?');
    params.push(roll);
  }
  if (type === 'photo' || type === 'video') {
    clauses.push('media.type = ?');
    params.push(type);
  }
  if (albumId) {
    clauses.push('media.album_id = ?');
    params.push(albumId);
  }
  if (month) {
    clauses.push(`${MEDIA_MONTH} = ?`);
    params.push(month === 'sem_data' ? '' : month);
  }

  function select(extraClauses = [], extraParams = [], rowLimit = null) {
    const filters = [...clauses, ...extraClauses];
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const bounded = rowLimit === null ? '' : 'LIMIT ?';
    const values = [...params, ...extraParams];
    if (rowLimit !== null) values.push(rowLimit);
    return db.prepare(`${SELECT_MEDIA} ${where} ORDER BY ${MEDIA_ORDER} ${bounded}`).all(...values);
  }

  if (limit === null) return select().map(publicMedia);

  const pageSize = limit + 1;
  let rows;
  if (cursor === null) {
    rows = select([], [], pageSize);
  } else {
    const [takenAt, id] = decodeMediaCursor(cursor);
    if (takenAt === null) {
      rows = select(['media.taken_at IS NULL', 'media.id < ?'], [id], pageSize);
    } else {
      rows = select(['(media.taken_at, media.id) < (?, ?)'], [takenAt, id], pageSize);
      if (rows.length < pageSize) {
        rows.push(...select(['media.taken_at IS NULL'], [], pageSize - rows.length));
      }
    }
  }
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  const last = rows.at(-1);
  return {
    items: rows.map(publicMedia),
    nextCursor: hasMore
      ? Buffer.from(JSON.stringify([last.taken_at, last.id])).toString('base64url')
      : null,
  };
}

export function getMedia(id) {
  const row = db.prepare(`${SELECT_MEDIA} WHERE media.id = ?`).get(id);
  return row ? publicMedia(row) : null;
}

export function listDateGroups({ albumId = null } = {}) {
  return db
    .prepare(
      `SELECT COALESCE(NULLIF(${MEDIA_MONTH}, ''), 'sem_data') AS month,
              COUNT(*) AS count,
              SUM(CASE WHEN type = 'photo' THEN 1 ELSE 0 END) AS photos,
              SUM(CASE WHEN type = 'video' THEN 1 ELSE 0 END) AS videos
         FROM media
        ${albumId ? 'WHERE media.album_id = @albumId' : ''}
        GROUP BY month
        ORDER BY month = 'sem_data', month DESC`
    )
    .all(...(albumId ? [{ albumId }] : []));
}

export function listAlbums() {
  const rows = db
    .prepare(
      `SELECT a.id, a.name, a.slug, a.created_at,
              COUNT(m.id) AS count,
              SUM(CASE WHEN m.type = 'photo' THEN 1 ELSE 0 END) AS photos,
              SUM(CASE WHEN m.type = 'video' THEN 1 ELSE 0 END) AS videos,
              (SELECT m2.sha256 FROM media m2
                WHERE m2.album_id = a.id
                ORDER BY m2.taken_at DESC, m2.id DESC LIMIT 1) AS cover_sha,
              (SELECT m2.type FROM media m2
                WHERE m2.album_id = a.id
                ORDER BY m2.taken_at DESC, m2.id DESC LIMIT 1) AS cover_type
         FROM albums a
         LEFT JOIN media m ON m.album_id = a.id
        GROUP BY a.id
        ORDER BY a.name COLLATE NOCASE ASC`
    )
    .all();

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    count: row.count || 0,
    photoCount: row.photos || 0,
    videoCount: row.videos || 0,
    cover: row.cover_sha
      ? {
          sha256: row.cover_sha,
          type: row.cover_type,
          thumb: `/media/thumb/${row.cover_sha}.webp`,
          display: `/media/display/${row.cover_sha}.webp`,
        }
      : null,
  }));
}

export function albumExists(id) {
  return Boolean(db.prepare('SELECT 1 FROM albums WHERE id = ?').get(id));
}

export function createAlbum(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    const error = new Error('informe um nome para o álbum');
    error.status = 400;
    throw error;
  }

  const duplicate = db
    .prepare('SELECT 1 FROM albums WHERE name = ? COLLATE NOCASE')
    .get(trimmed);
  if (duplicate) {
    const error = new Error('já existe um álbum com esse nome');
    error.status = 409;
    throw error;
  }

  let slug = slugify(trimmed);
  if (db.prepare('SELECT 1 FROM albums WHERE slug = ?').get(slug)) {
    slug = `${slug}_${Date.now().toString(36)}`;
  }

  const result = db
    .prepare('INSERT INTO albums (name, slug, created_at) VALUES (?, ?, ?)')
    .run(trimmed.slice(0, 80), slug, new Date().toISOString());
  return db.prepare('SELECT * FROM albums WHERE id = ?').get(result.lastInsertRowid);
}

export function deleteAlbum(id) {
  return db.prepare('DELETE FROM albums WHERE id = ?').run(id).changes > 0;
}

export function listRolls() {
  return db
    .prepare(
      `SELECT roll, COUNT(*) AS count,
              SUM(CASE WHEN type = 'photo' THEN 1 ELSE 0 END) AS photos,
              SUM(CASE WHEN type = 'video' THEN 1 ELSE 0 END) AS videos
         FROM media
        WHERE roll IS NOT NULL AND roll <> ''
        GROUP BY roll
        ORDER BY roll DESC`
    )
    .all();
}

export function getStats() {
  const totals = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(bytes), 0) AS bytes,
              MIN(taken_at) AS firstTaken,
              MAX(taken_at) AS lastTaken,
              SUM(CASE WHEN type = 'photo' THEN 1 ELSE 0 END) AS photoCount,
              SUM(CASE WHEN type = 'video' THEN 1 ELSE 0 END) AS videoCount
         FROM media`
    )
    .get();
  const camera = db
    .prepare(
      `SELECT camera_model FROM media
        WHERE camera_model IS NOT NULL AND camera_model <> ''
        ORDER BY taken_at DESC LIMIT 1`
    )
    .get();
  const albumCount = db.prepare('SELECT COUNT(*) AS count FROM albums').get().count;
  return {
    ...totals,
    photoCount: totals.photoCount || 0,
    videoCount: totals.videoCount || 0,
    albumCount: albumCount || 0,
    cameraModel: camera?.camera_model || null,
  };
}

export async function deleteMedia(id) {
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(id);
  if (!row) return false;

  db.prepare('DELETE FROM media WHERE id = ?').run(id);
  await removeFiles(row.sha256, row.stored_name);
  return true;
}

const SELECT_NOTE = `
  SELECT notes.*, media.sha256 AS media_sha256, media.type AS media_type,
         media.original_name AS media_name, media.title AS media_title
    FROM notes
    LEFT JOIN media ON media.id = notes.media_id
`;

function publicNote(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    body: row.body || '',
    createdAt: row.created_at,
    media: row.media_id
      ? {
          id: row.media_id,
          name: row.media_name,
          title: row.media_title || '',
          type: row.media_type,
          sha256: row.media_sha256,
          thumb: `/media/thumb/${row.media_sha256}.webp`,
          display: `/media/display/${row.media_sha256}.webp`,
        }
      : null,
  };
}

export function listNotes() {
  return db
    .prepare(`${SELECT_NOTE} ORDER BY notes.created_at DESC, notes.id DESC`)
    .all()
    .map(publicNote);
}

export function listNoteLinks() {
  return db.prepare('SELECT slug FROM notes ORDER BY created_at DESC, id DESC').all();
}

function getNote(id) {
  const row = db.prepare(`${SELECT_NOTE} WHERE notes.id = ?`).get(id);
  return row ? publicNote(row) : null;
}

function slugify(title) {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return base || `nota_${Date.now()}`;
}

function assertMediaExists(mediaId) {
  const media = db.prepare('SELECT id FROM media WHERE id = ?').get(mediaId);
  if (!media) {
    const error = new Error('mídia não encontrada');
    error.status = 400;
    throw error;
  }
}

function assertMediaFree(mediaId, exceptNoteId = null) {
  const params = [mediaId];
  let sql = 'SELECT id FROM notes WHERE media_id = ?';
  if (exceptNoteId !== null) {
    sql += ' AND id <> ?';
    params.push(exceptNoteId);
  }

  const existing = db.prepare(sql).get(...params);
  if (existing) {
    const error = new Error('essa mídia já tem um ensaio associado');
    error.status = 409;
    throw error;
  }
}

export function createNote({ title, body = '', mediaId = null }) {
  if (mediaId) {
    assertMediaExists(mediaId);
    assertMediaFree(mediaId);
  }

  let slug = slugify(title);
  const exists = db.prepare('SELECT 1 FROM notes WHERE slug = ?').get(slug);
  if (exists) slug = `${slug}_${Date.now().toString(36)}`;

  const result = db
    .prepare(
      'INSERT INTO notes (slug, title, body, created_at, media_id) VALUES (?, ?, ?, ?, ?)'
    )
    .run(slug, title, body, new Date().toISOString(), mediaId || null);
  return getNote(result.lastInsertRowid);
}

export function updateNote(id, { mediaId, title, body } = {}) {
  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
  if (!note) {
    const error = new Error('nota não encontrada');
    error.status = 404;
    throw error;
  }

  let nextMediaId = note.media_id ?? null;
  if (mediaId !== undefined) {
    if (mediaId === null || mediaId === '') {
      nextMediaId = null;
    } else {
      assertMediaExists(mediaId);
      assertMediaFree(mediaId, id);
      nextMediaId = mediaId;
    }
  }

  const nextTitle = title !== undefined && title !== null ? title : note.title;
  const nextBody = body !== undefined && body !== null ? body : note.body;

  db.prepare('UPDATE notes SET media_id = ?, title = ?, body = ? WHERE id = ?').run(
    nextMediaId,
    nextTitle,
    nextBody,
    id
  );
  return getNote(id);
}

export function deleteNote(id) {
  return db.prepare('DELETE FROM notes WHERE id = ?').run(id).changes > 0;
}
