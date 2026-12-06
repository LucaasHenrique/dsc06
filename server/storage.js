import fs from 'node:fs';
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
