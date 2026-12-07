import Database from 'better-sqlite3';
import { DB_PATH } from './config.js';
import { ensureStorage } from './storage.js';

ensureStorage();

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT NOT NULL,
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_recovery TEXT,
    totp_last_step INTEGER
  );

  CREATE TABLE IF NOT EXISTS albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sha256 TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 'photo',
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    ext TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    duration_ms INTEGER,
    taken_at TEXT,
    uploaded_at TEXT NOT NULL,
    camera_make TEXT,
    camera_model TEXT,
    video_codec TEXT,
    audio_codec TEXT,
    has_audio INTEGER NOT NULL DEFAULT 0,
    exif_json TEXT,
    caption TEXT,
    title TEXT,
    roll TEXT,
    album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_media_taken_at ON media(taken_at);
  CREATE INDEX IF NOT EXISTS idx_media_roll ON media(roll);
  CREATE INDEX IF NOT EXISTS idx_media_type ON media(type);

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    media_id INTEGER REFERENCES media(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    referrer TEXT,
    visitor_hash TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    device TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_visits_created_at ON visits(created_at);
  CREATE INDEX IF NOT EXISTS idx_visits_visitor ON visits(visitor_hash);
`);

const legacyPhotos = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'photos'")
  .get();

if (legacyPhotos) {
  const mediaCount = db.prepare('SELECT COUNT(*) AS count FROM media').get().count;
  if (mediaCount === 0) {
    db.exec(`
      INSERT INTO media
        (sha256, type, original_name, stored_name, ext, bytes, width, height,
         taken_at, uploaded_at, camera_make, camera_model, exif_json, caption, roll)
      SELECT
        sha256, 'photo', original_name, stored_name, ext, bytes, width, height,
        taken_at, uploaded_at, camera_make, camera_model, exif_json, caption, roll
      FROM photos
    `);
  }
}

const mediaColumns = db
  .prepare('PRAGMA table_info(media)')
  .all()
  .map((column) => column.name);

if (!mediaColumns.includes('album_id')) {
  db.exec(
    'ALTER TABLE media ADD COLUMN album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL'
  );
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_media_album_order ON media(album_id, taken_at DESC, id DESC);
  DROP INDEX IF EXISTS idx_media_album;
`);

if (!mediaColumns.includes('title')) {
  db.exec('ALTER TABLE media ADD COLUMN title TEXT');
}

const noteColumns = db
  .prepare('PRAGMA table_info(notes)')
  .all()
  .map((column) => column.name);

if (!noteColumns.includes('media_id')) {
  db.exec(
    'ALTER TABLE notes ADD COLUMN media_id INTEGER REFERENCES media(id) ON DELETE CASCADE'
  );
}

db.exec(
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_media_unique ON notes(media_id) WHERE media_id IS NOT NULL'
);

const adminColumns = db
  .prepare('PRAGMA table_info(admin)')
  .all()
  .map((column) => column.name);

if (!adminColumns.includes('totp_secret')) {
  db.exec('ALTER TABLE admin ADD COLUMN totp_secret TEXT');
}
if (!adminColumns.includes('totp_enabled')) {
  db.exec('ALTER TABLE admin ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
}
if (!adminColumns.includes('totp_recovery')) {
  db.exec('ALTER TABLE admin ADD COLUMN totp_recovery TEXT');
}
if (!adminColumns.includes('totp_last_step')) {
  db.exec('ALTER TABLE admin ADD COLUMN totp_last_step INTEGER');
}
