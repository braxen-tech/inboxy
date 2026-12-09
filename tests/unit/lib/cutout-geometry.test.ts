import { describe, expect, it } from "vitest";
import { alphaBounds, alphaCoverage, cutoutLooksRight, fitWithin, padBox } from "@/lib/cutout-geometry";

/** RGBA image of `w`×`h` with the given pixels opaque. */
function image(w: number, h: number, opaque: [number, number][]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (const [x, y] of opaque) data[(y * w + x) * 4 + 3] = 255;
  return data;
}

describe("cutout geometry", () => {
  it("finds the box around the opaque pixels", () => {
    const px = image(10, 8, [[2, 3], [6, 5], [4, 7]]);
    expect(alphaBounds(px, 10, 8)).toEqual({ x: 2, y: 3, width: 5, height: 5 });
  });

  it("returns null for a fully transparent image", () => {
    expect(alphaBounds(image(4, 4, []), 4, 4)).toBeNull();
  });

  it("ignores near-transparent pixels (matting noise)", () => {
    const px = image(4, 4, [[1, 1]]);
    px[(3 * 4 + 3) * 4 + 3] = 10; // faint pixel at (3,3)
    expect(alphaBounds(px, 4, 4)).toEqual({ x: 1, y: 1, width: 1, height: 1 });
  });

  it("measures how much of the image the subject covers", () => {
    expect(alphaCoverage(image(2, 2, [[0, 0]]), 2, 2)).toBe(0.25);
    expect(alphaCoverage(new Uint8ClampedArray(0), 0, 0)).toBe(0);
  });

  it("pads the box but stays inside the image", () => {
    expect(padBox({ x: 0, y: 10, width: 50, height: 80 }, 100, 100, 0.1)).toEqual({ x: 0, y: 2, width: 58, height: 96 });
  });

  it("fits inside a max size without upscaling", () => {
    expect(fitWithin(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("rejects cutouts that found nothing or kept the whole photo", () => {
    expect(cutoutLooksRight(0.02)).toBe(false);
    expect(cutoutLooksRight(0.98)).toBe(false);
    expect(cutoutLooksRight(0.4)).toBe(true);
  });
});
