import fs from 'node:fs';
import { statfs } from 'node:fs/promises';
import {
  DATA_DIR,
  UPLOADS_DIR,
  ORIGINALS_DIR,
  TMP_DIR,
  THUMBS_DIR,
  DISPLAY_DIR,
  ZOOM_DIR,
  PLAY_DIR,
} from './config.js';

export function ensureStorage() {
  for (const dir of [
    DATA_DIR,
    UPLOADS_DIR,
    ORIGINALS_DIR,
    TMP_DIR,
    THUMBS_DIR,
    DISPLAY_DIR,
    ZOOM_DIR,
    PLAY_DIR,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export async function getUploadCapacityBytes() {
  const filesystem = await statfs(ORIGINALS_DIR).catch(() => null);
  const bytes = filesystem ? filesystem.blocks * filesystem.bsize : 0;
  return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
}
