import { Router } from 'express';
import multer from 'multer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomToken } from '../../common/crypto.js';
import { badRequest } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { audit } from '../../common/audit.js';

export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

/**
 * Detect the real image type from its magic bytes — the client-supplied MIME type and file
 * name are ignored. SVG is rejected because it can carry script.
 */
function sniffImage(buf: Buffer): 'jpg' | 'png' | 'webp' | 'avif' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 4, 12) === 'ftypavif') return 'avif';
  return null;
}

export const uploadsRouter = Router();

uploadsRouter.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('NO_FILE', 'Choose an image to upload');
  const ext = sniffImage(req.file.buffer);
  if (!ext) throw badRequest('UNSUPPORTED_FILE', 'Only JPG, PNG, WebP or AVIF images are allowed');
  const month = new Date().toISOString().slice(0, 7);
  const dir = path.join(UPLOAD_ROOT, month);
  await mkdir(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${randomToken(9)}.${ext}`;
  await writeFile(path.join(dir, name), req.file.buffer, { flag: 'wx' });
  const url = `/uploads/${month}/${name}`;
  await audit(req, 'upload.create', 'Upload', null, { url, size: req.file.size });
  res.status(201).json({ url });
});
