"use client";
import { useTranslations } from "next-intl";

import { useRef, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadStoreImage } from "@/components/store/image-upload";
import { CutoutError, cutOutPortrait, type CutoutProgress } from "@/lib/cutout";

/** Transparent checkerboard behind the cutout, so the creator sees the background is gone. */
const CHECKER =
  "repeating-conic-gradient(color-mix(in oklab, currentColor 10%, transparent) 0% 25%, transparent 0% 50%) 50% / 18px 18px";

/**
 * Upload for the "Foto recortada" hero: the background is removed in the browser (MODNet), then only the
 * cutout is stored. Can also start from the profile photo already on the page.
 */
export function CutoutUpload({
  orgSlug,
  value,
  profilePhotoUrl,
  onChange,
}: {
  orgSlug: string;
  value: string | null;
  profilePhotoUrl: string | null;
  onChange: (url: string | null) => void;
}) {
  const t = useTranslations("cutoutUpload");
  const tu = useTranslations("imageUpload");
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<CutoutProgress | "uploading" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;

  async function run(source: Blob) {
    setError(null);
    setProgress({ stage: "download", percent: 0 });
    try {
      const cutout = await cutOutPortrait(source, setProgress);
      setProgress("uploading");
      onChange(await uploadStoreImage(orgSlug, cutout, { uploadFailed: tu("uploadFailed"), imageTooLargeUse: tu("imageTooLargeUse") }));
    } catch (e) {
      setError(e instanceof CutoutError || e instanceof Error ? e.message : t("couldnTCutOut"));
    } finally {
      setProgress(null);
    }
  }

  async function fromProfile() {
    if (!profilePhotoUrl) return;
    try {
      const res = await fetch(profilePhotoUrl);
      if (!res.ok) throw new Error();
      await run(await res.blob());
    } catch {
      setError(t("couldnTOpenYour"));
    }
  }

  const status =
    progress === "uploading"
      ? t("savingTheCutout")
      : progress?.stage === "cutting"
        ? t("removingTheBackground")
        : progress?.stage === "download"
          ? progress.percent > 0 && progress.percent < 100
            ? t("preparingFirst", { percent: progress.percent })
            : t("preparingTheCutout")
          : null;

  return (
    <div className="space-y-3">
      <div
        className="relative flex h-56 items-end justify-center overflow-hidden rounded-lg border bg-muted/40 text-muted-foreground"
        style={{ background: value ? CHECKER : undefined }}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={t("yourCutout")} className="max-h-full max-w-full object-contain" />
        ) : (
          <div className="m-auto flex flex-col items-center gap-2 px-6 text-center text-sm">
            <Sparkles className="size-5" />
            {t("uploadAPhotoOf")}
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/85 text-sm text-foreground" role="status" aria-live="polite">
            <Loader2 className="size-5 animate-spin" />
            {status}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={value ? "outline" : "default"} disabled={busy} onClick={() => inputRef.current?.click()}>
          {value ? <RefreshCw /> : <Upload />} {value ? t("changePhoto") : t("uploadPhoto")}
        </Button>
        {!value && profilePhotoUrl && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={fromProfile}>
            {t("useMyProfilePhoto")}
          </Button>
        )}
        {value && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
            <Trash2 /> Remover
          </Button>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        {t("tips")}
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void run(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
