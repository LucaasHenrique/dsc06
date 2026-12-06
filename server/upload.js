import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';

import { TMP_DIR, MAX_UPLOAD_BYTES, MAX_FILES_PER_REQUEST } from './config.js';
import { kindForName } from './formats.js';

export class UploadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UploadError';
    this.status = 400;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TMP_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const detected = kindForName(file.originalname);
  if (!detected) {
    return cb(
      new UploadError(
        `${file.originalname}: formato não suportado (JPG, MP4, MOV, AVI, MKV, WEBM, 3GP, MTS, WMV…)`
      )
    );
  }
  cb(null, true);
}

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: MAX_FILES_PER_REQUEST,
  },
});
