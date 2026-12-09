"use client";

import { alphaBounds, alphaCoverage, cutoutLooksRight, fitWithin, padBox } from "@/lib/cutout-geometry";

/**
 * Removes the background of a portrait in the creator's browser: the photo is never sent to an AI service.
 * Model: MODNet (portrait matting, Apache-2.0) through transformers.js, downloaded once (~25 MB) and cached.
 */

const MODEL = "Xenova/modnet";
const MAX_SIDE = 1600;

export type CutoutProgress = { stage: "download"; percent: number } | { stage: "cutting" };

export class CutoutError extends Error {}

type Segmenter = (image: unknown) => Promise<{ toCanvas(): HTMLCanvasElement | OffscreenCanvas }>;
let segmenter: Promise<Segmenter> | null = null;

function loadSegmenter(onProgress: (p: CutoutProgress) => void): Promise<Segmenter> {
  segmenter ??= (async () => {
    const { pipeline } = await import("@huggingface/transformers");
    // WASM on purpose: with WebGPU this model returned broken masks (holes, background kept) in testing.
    const run = await pipeline("background-removal", MODEL, {
      device: "wasm",
      dtype: "fp32",
      progress_callback: (info: { status: string; progress?: number }) => {
        if (info.status === "progress_total" && typeof info.progress === "number") {
          onProgress({ stage: "download", percent: Math.round(info.progress) });
        }
      },
    });
    return run as unknown as Segmenter;
  })().catch((e) => {
    segmenter = null; // let the next try download again
    throw e;
  });
  return segmenter;
}

async function toCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const size = fitWithin(bitmap.width, bitmap.height, MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new CutoutError("Não foi possível gerar a imagem."))), type, quality),
  );
}

/** Returns the person cut out on a transparent background (WebP, or PNG where WebP can't be encoded). */
export async function cutOutPortrait(file: Blob, onProgress: (p: CutoutProgress) => void): Promise<Blob> {
  const source = await toCanvas(file);
  let run: Segmenter;
  try {
    run = await loadSegmenter(onProgress);
  } catch {
    throw new CutoutError("Não foi possível carregar o recorte automático neste navegador. Tente no Chrome ou no Edge atualizados.");
  }
  onProgress({ stage: "cutting" });

  const { RawImage } = await import("@huggingface/transformers");
  const out = await run(RawImage.fromCanvas(source));
  const result = out.toCanvas() as HTMLCanvasElement;
  const ctx = result.getContext("2d")!;
  const pixels = ctx.getImageData(0, 0, result.width, result.height).data;

  if (!cutoutLooksRight(alphaCoverage(pixels, result.width, result.height))) {
    throw new CutoutError("Não encontramos uma pessoa nessa foto. Use uma foto sua, da cintura para cima, com fundo simples.");
  }
  const bounds = alphaBounds(pixels, result.width, result.height)!;
  const box = padBox(bounds, result.width, result.height);

  // Crop to the person so the layout can sit them on the bottom of the hero.
  const cropped = document.createElement("canvas");
  cropped.width = box.width;
  cropped.height = box.height;
  cropped.getContext("2d")!.drawImage(result, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);

  const webp = await canvasToBlob(cropped, "image/webp", 0.9);
  return webp.type === "image/webp" ? webp : canvasToBlob(cropped, "image/png");
}
