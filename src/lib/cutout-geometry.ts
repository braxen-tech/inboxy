/**
 * Pure helpers for the hero photo cutout (the model runs in the browser: src/lib/cutout.ts).
 * Works on RGBA pixel data: alpha is every 4th byte.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Smallest box holding every pixel more opaque than `threshold`, or null when the image is empty. */
export function alphaBounds(rgba: ArrayLike<number>, width: number, height: number, threshold = 16): Box | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3]! > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** Share of the image (0–1) the subject covers. */
export function alphaCoverage(rgba: ArrayLike<number>, width: number, height: number, threshold = 16): number {
  const total = width * height;
  if (!total) return 0;
  let opaque = 0;
  for (let i = 3; i < total * 4; i += 4) if (rgba[i]! > threshold) opaque++;
  return opaque / total;
}

/** Grows a box by `pad` (share of its larger side) on every side, kept inside the image. */
export function padBox(box: Box, width: number, height: number, pad = 0.02): Box {
  const p = Math.round(Math.max(box.width, box.height) * pad);
  const x = Math.max(0, box.x - p);
  const y = Math.max(0, box.y - p);
  return { x, y, width: Math.min(width, box.x + box.width + p) - x, height: Math.min(height, box.y + box.height + p) - y };
}

/** Size that fits inside `max` on the longer side, keeping the ratio (never upscales). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Whether a cutout is usable: a person usually covers 8–92% of a portrait. Outside that the model most likely
 * found nothing (or kept the whole background).
 */
export function cutoutLooksRight(coverage: number): boolean {
  return coverage >= 0.08 && coverage <= 0.92;
}
