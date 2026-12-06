import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT, 'data');

export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(ROOT, 'uploads');

export const ORIGINALS_DIR = path.join(UPLOADS_DIR, 'originals');
export const TMP_DIR = path.join(UPLOADS_DIR, 'tmp');
export const THUMBS_DIR = path.join(UPLOADS_DIR, 'derived', 'thumb');
export const DISPLAY_DIR = path.join(UPLOADS_DIR, 'derived', 'display');
export const ZOOM_DIR = path.join(UPLOADS_DIR, 'derived', 'zoom');
export const PLAY_DIR = path.join(UPLOADS_DIR, 'derived', 'play');

export const DB_PATH = path.join(DATA_DIR, 'dsc06.db');
export const SECRET_PATH = path.join(DATA_DIR, 'session.secret');

export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '0.0.0.0';

export const MAX_UPLOAD_BYTES = Number(
  process.env.MAX_UPLOAD_BYTES || 2 * 1024 * 1024 * 1024
);
export const MAX_FILES_PER_REQUEST = Number(process.env.MAX_FILES_PER_REQUEST || 20);

export const VIDEO_MAX_EDGE = Number(process.env.VIDEO_MAX_EDGE || 1920);
export const VIDEO_CRF = Number(process.env.VIDEO_CRF || 20);
export const VIDEO_PRESET = process.env.VIDEO_PRESET || 'fast';

export const MAX_CONCURRENT_UPLOADS = Number(process.env.MAX_CONCURRENT_UPLOADS || 1);

export const RATE_LIMIT_API = Number(process.env.RATE_LIMIT_API || 240);
export const RATE_LIMIT_LOGIN = Number(process.env.RATE_LIMIT_LOGIN || 10);
export const RATE_LIMIT_UPLOAD = Number(process.env.RATE_LIMIT_UPLOAD || 60);
export const RATE_LIMIT_WRITE = Number(process.env.RATE_LIMIT_WRITE || 60);
export const RATE_LIMIT_MEDIA = Number(process.env.RATE_LIMIT_MEDIA || 1200);

export const NODE_ENV = process.env.NODE_ENV || 'development';
export const COOKIE_SECURE =
  process.env.COOKIE_SECURE === '1' || NODE_ENV === 'production';

export const HSTS_ENABLED =
  process.env.ENABLE_HSTS === '1' || NODE_ENV === 'production';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
