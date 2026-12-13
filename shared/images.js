/**
 * Image helpers: HEIC conversion + downscale for OCR
 */

export function isHeicFile(file) {
  const t = (file.type || '').toLowerCase();
  const n = (file.name || '').toLowerCase();
  return t === 'image/heic' || t === 'image/heif' || n.endsWith('.heic') || n.endsWith('.heif');
}

/**
 * Convert HEIC/HEIF → JPEG and downscale huge phone photos so browser OCR works.
 */
export async function normalizeImageFile(file) {
  let working = file;
  if (isHeicFile(file)) {
    if (typeof heic2any === 'undefined') {
      throw new Error('HEIC converter not loaded. Refresh the page or use JPG/PNG.');
    }
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    working = new File(
      [blob],
      (file.name || 'photo').replace(/\.heic$/i, '.jpg').replace(/\.heif$/i, '.jpg'),
      { type: 'image/jpeg' }
    );
  }
  try {
    const bitmap = await createImageBitmap(working);
    const maxSide = 2000;
    const w = bitmap.width;
    const h = bitmap.height;
    if (Math.max(w, h) <= maxSide && working.type && working.type.startsWith('image/')) {
      bitmap.close?.();
      return working;
    }
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, cw, ch);
    bitmap.close?.();
    const out = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
    if (!out) return working;
    return new File(
      [out],
      (working.name || 'photo.jpg').replace(/\.[^.]+$/, '.jpg'),
      { type: 'image/jpeg' }
    );
  } catch (err) {
    console.warn('normalize resize failed', err);
    return working;
  }
}
