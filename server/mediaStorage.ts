import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MEDIA_DIR = path.resolve(process.cwd(), 'server-storage', 'media');
export const ASSETS_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

fs.mkdirSync(MEDIA_DIR, { recursive: true });

const ALLOWED_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
};

const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|mp4|webm|wav|mp3|ogg)$/;

export function isValidMediaFilename(filename: string): boolean {
  return SAFE_FILENAME_RE.test(filename);
}

export function resolveSafeMediaPath(filename: string): string | null {
  if (!isValidMediaFilename(filename)) return null;
  const resolved = path.resolve(MEDIA_DIR, filename);
  if (!resolved.startsWith(MEDIA_DIR + path.sep)) return null;
  return resolved;
}

export function resolveLocalAssetOrMedia(urlOrPath: string): { buffer: Buffer; mimeType: string; filePath: string } | null {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;

  if (urlOrPath.startsWith('/api/media/')) {
    const filename = urlOrPath.slice('/api/media/'.length).split('?')[0];
    const safePath = resolveSafeMediaPath(filename);
    if (!safePath || !fs.existsSync(safePath)) return null;
    const ext = path.extname(filename).toLowerCase().slice(1);
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      mp4: 'video/mp4',
      webm: 'video/webm',
      wav: 'audio/wav',
      mp3: 'audio/mpeg',
      ogg: 'audio/ogg',
    };
    return {
      buffer: fs.readFileSync(safePath),
      mimeType: mimeMap[ext] || 'application/octet-stream',
      filePath: safePath,
    };
  }

  if (urlOrPath.startsWith('/src/assets/images/')) {
    const filename = urlOrPath.slice('/src/assets/images/'.length).split('?')[0];
    if (!SAFE_FILENAME_RE.test(filename)) return null;
    const safePath = path.resolve(ASSETS_IMAGES_DIR, filename);
    if (!safePath.startsWith(ASSETS_IMAGES_DIR + path.sep) || !fs.existsSync(safePath)) return null;
    return {
      buffer: fs.readFileSync(safePath),
      mimeType: filename.endsWith('.png') ? 'image/png' : 'image/jpeg',
      filePath: safePath,
    };
  }

  return null;
}

export function saveMediaBuffer(buffer: Buffer, mimeType: string, prefix = 'asset'): { filename: string; url: string; filePath: string; mimeType: string } {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_EXTENSIONS[cleanMime];
  if (!ext) {
    throw new Error(`Unsupported media MIME type: ${cleanMime}`);
  }
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'asset';
  const filename = `${safePrefix}_${crypto.randomUUID()}.${ext}`;
  const filePath = resolveSafeMediaPath(filename)!;
  fs.writeFileSync(filePath, buffer);
  return {
    filename,
    url: `/api/media/${filename}`,
    filePath,
    mimeType: cleanMime,
  };
}

export function saveBase64Media(base64Data: string, mimeType: string, prefix = 'upload'): { filename: string; url: string; filePath: string; mimeType: string } {
  const stripped = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Empty media payload.');
  }
  if (buffer.length > 25 * 1024 * 1024) {
    throw new Error('Media upload exceeds 25MB limit.');
  }
  return saveMediaBuffer(buffer, mimeType, prefix);
}
