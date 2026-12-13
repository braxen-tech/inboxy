"use client";
import { useTranslations } from "next-intl";

import { useRef, useState } from "react";
import { Upload, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  orgSlug: string;
  label?: string;
}

const MAX_BYTES = 5 * 1024 * 1024;

/** Error texts, passed in by the component (this runs in the browser, so no server translations here). */
export interface UploadMessages {
  uploadFailed: string;
  imageTooLargeUse: string;
}

/** Phone photos are often over the 5 MB limit: shrink them (longest side 2400 px, JPEG) before sending. */
async function shrinkIfNeeded(file: Blob, msg: UploadMessages): Promise<Blob> {
  if (file.size <= MAX_BYTES || file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.88));
  if (!out || out.size > MAX_BYTES) throw new Error(msg.imageTooLargeUse);
  return out;
}

/** Sends an image to the store's storage and returns its public URL. */
export async function uploadStoreImage(orgSlug: string, image: Blob, msg: UploadMessages): Promise<string> {
  const file = await shrinkIfNeeded(image, msg);
  const res = await fetch("/api/store/upload-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgSlug, contentType: file.type }),
  });
  const { signedUrl, publicUrl, error: apiError } = await res.json().catch(() => ({ error: msg.uploadFailed }));
  if (!res.ok || apiError) throw new Error(apiError ?? msg.uploadFailed);
  const uploadRes = await fetch(signedUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!uploadRes.ok) throw new Error(msg.uploadFailed);
  return publicUrl as string;
}

export function ImageUpload({ value, onChange, orgSlug, label = "Imagem" }: ImageUploadProps) {
  const t = useTranslations("imageUpload");
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setUploading(true);
    try {
      onChange(await uploadStoreImage(orgSlug, file, { uploadFailed: t("uploadFailed"), imageTooLargeUse: t("imageTooLargeUse") }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("uploadFailed"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>

      {value ? (
        <div className="relative inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="" className="h-32 w-full max-w-xs rounded-lg object-cover" />
          <Button
            type="button"
            variant="destructive"
            size="icon"
            className="absolute -right-2 -top-2 size-6"
            onClick={() => onChange("")}
          >
            <X className="size-3" />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex h-32 w-full max-w-xs cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? (
            <><Loader2 className="size-5 animate-spin" /> {t("uploading")}</>
          ) : (
            <><Upload className="size-5" /> {t("clickToUpload")}</>
          )}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
