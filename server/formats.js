import path from 'node:path';

export const PHOTO_EXTS = new Set(['.jpg', '.jpeg']);

export const VIDEO_EXTS = new Set([
  '.mp4',
  '.m4v',
  '.mov',
  '.qt',
  '.avi',
  '.mkv',
  '.webm',
  '.3gp',
  '.3g2',
  '.mts',
  '.m2ts',
  '.mpg',
  '.mpeg',
  '.ts',
  '.wmv',
  '.flv',
  '.ogv',
]);

export function kindForName(name) {
  const ext = path.extname(name).toLowerCase();
  if (PHOTO_EXTS.has(ext)) return { kind: 'photo', ext };
  if (VIDEO_EXTS.has(ext)) return { kind: 'video', ext };
  return null;
}
