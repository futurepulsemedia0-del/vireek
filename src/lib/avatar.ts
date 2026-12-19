/**
 * Profile-photo helpers for My Account.
 * The pure functions (validation, crop maths, path building) have no DOM or project imports and are unit-tested.
 * resizeToSquare() uses canvas: re-encoding is what strips EXIF/GPS metadata and caps the stored size.
 */

export const AVATAR_BUCKET = 'avatars';
export const AVATAR_MAX_INPUT_BYTES = 5 * 1024 * 1024;
export const AVATAR_OUTPUT_SIZE = 256;
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';

const INPUT_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AvatarValidation = 'ok' | 'badType' | 'tooLarge' | 'empty';

export function validateAvatarFile(file: { type: string; size: number }): AvatarValidation {
  if (!INPUT_TYPES.has(file.type)) return 'badType';
  if (file.size <= 0) return 'empty';
  if (file.size > AVATAR_MAX_INPUT_BYTES) return 'tooLarge';
  return 'ok';
}

/** Largest centred square inside a w×h image. */
export function squareCrop(width: number, height: number): { sx: number; sy: number; size: number } {
  const size = Math.max(1, Math.min(width, height));
  return { sx: Math.floor((width - size) / 2), sy: Math.floor((height - size) / 2), size };
}

export function avatarObjectPath(userId: string, ext: 'webp' | 'jpg', now: number = Date.now()): string {
  if (!UUID.test(userId)) throw new Error('Invalid user id');
  return `${userId}/avatar-${Math.max(0, Math.trunc(now))}.${ext}`;
}

/**
 * Returns the object path inside the avatars bucket for a public URL that belongs to `userId`,
 * or null for anything else (other users, other buckets, external URLs). Used so we only ever delete our own files.
 */
export function ownAvatarPathFromUrl(url: string | null | undefined, userId: string): string | null {
  if (!url || !UUID.test(userId)) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const i = url.indexOf(marker);
  if (i === -1) return null;
  const path = decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
  const parts = path.split('/');
  if (parts.length !== 2 || parts[0] !== userId || !/^avatar-\d+\.(webp|jpg)$/.test(parts[1])) return null;
  return path;
}

async function loadBitmap(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode_failed'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/** Centre-crops to a square, scales to `size`, and re-encodes (WebP, JPEG fallback). Throws Error('decode_failed') for unreadable images. */
export async function resizeToSquare(file: Blob, size: number = AVATAR_OUTPUT_SIZE): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const bmp = await loadBitmap(file);
  try {
    if (!bmp.width || !bmp.height) throw new Error('decode_failed');
    const { sx, sy, size: side } = squareCrop(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('decode_failed');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp.source, sx, sy, side, side, 0, 0, size, size);
    const webp = await canvasToBlob(canvas, 'image/webp', 0.86);
    if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' };
    const jpg = await canvasToBlob(canvas, 'image/jpeg', 0.88);
    if (!jpg) throw new Error('decode_failed');
    return { blob: jpg, ext: 'jpg' };
  } finally {
    bmp.close();
  }
}
