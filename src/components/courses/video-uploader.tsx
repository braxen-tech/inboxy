"use client";
import { useTranslations } from "next-intl";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  lessonId: string;
  onUploaded?: () => void;
}

type UploadState = "idle" | "uploading" | "done" | "error";

export function VideoUploader({ lessonId, onUploaded }: Props) {
  const t = useTranslations("videoUploader");
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleFile(file: File) {
    setState("uploading");
    setProgress(0);
    setErrorMsg("");

    try {
      // 1. Get a direct upload URL from our API
      const res = await fetch("/api/mux/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId }),
      });

      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? t("couldnTGetThe"));
      }

      const { uploadUrl } = (await res.json()) as { uploadUrl: string };

      // 2. Upload directly to MUX using XHR for progress tracking
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type || "video/mp4");

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(t("uploadFailed", { status: xhr.status })));
        };

        xhr.onerror = () => reject(new Error(t("networkErrorDuringUpload")));
        xhr.send(file);
      });

      setState("done");
      onUploaded?.();
    } catch (err) {
      setState("error");
      setErrorMsg(err instanceof Error ? err.message : t("unknownError"));
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }

  if (state === "uploading") {
    return (
      <div className="space-y-2">
        <div className="h-2 rounded-full bg-muted overflow-hidden" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-sm text-muted-foreground">{t("progress", { progress })}</p>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div role="status" className="rounded-md bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 p-3 text-sm text-green-800 dark:text-green-400">
        {t("uploadCompleteTheVideo")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {state === "error" && (
        <p role="alert" className="text-sm text-destructive">{errorMsg}</p>
      )}
      <div
        className="rounded-lg border-2 border-dashed p-8 text-center cursor-pointer hover:bg-muted/40 transition-colors"
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file) handleFile(file);
        }}
      >
        <p className="text-sm text-muted-foreground">{t("dragAVideoFile")}</p>
        <p className="text-xs text-muted-foreground mt-1">{t("mp4MovAviNo")}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}>
          {t("chooseVideo")}
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleChange}
      />
    </div>
  );
}
