"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

declare global {
  interface Window {
    Inboxy?: { open?: () => void; isOpen?: () => boolean; wasOpened?: () => boolean };
  }
}

/** A short, soft two-note chime (Web Audio, no file). Browsers only allow it after the visitor touched the page. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === "suspended") {
      void ctx.close();
      return;
    }
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.12;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Sound is a nicety: never break the page for it.
  }
}

/**
 * The store's AI opens by itself after a while (set in the editor): once per visit, only if the visitor has not
 * opened it yet. On phones a bubble appears instead, since the chat would cover the whole screen.
 */
export function StoreAssistantNudge({
  orgSlug,
  autoOpenSeconds,
  sound,
  greeting,
}: {
  orgSlug: string;
  autoOpenSeconds: number;
  sound: boolean;
  greeting: string;
}) {
  const t = useTranslations("storeSite");
  const [bubble, setBubble] = useState(false);

  useEffect(() => {
    if (!autoOpenSeconds) return;
    const key = `inboxy:store-ai-nudged:${orgSlug}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      // Private mode without storage: still nudge, at most once per page view.
    }
    const timer = window.setTimeout(() => {
      const api = window.Inboxy;
      if (document.visibilityState !== "visible" || !api?.open || api.isOpen?.() || api.wasOpened?.()) return;
      try {
        sessionStorage.setItem(key, "1");
      } catch {}
      if (sound) chime();
      if (window.matchMedia("(min-width: 768px)").matches) api.open();
      else setBubble(true);
    }, autoOpenSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [orgSlug, autoOpenSeconds, sound]);

  if (!bubble) return null;
  return (
    <div className="cs-ai-nudge" role="status">
      <button
        type="button"
        className="cs-ai-nudge__text"
        onClick={() => {
          setBubble(false);
          window.Inboxy?.open?.();
        }}
      >
        {greeting || t("nudge")}
      </button>
      <button type="button" className="cs-ai-nudge__close" aria-label="Fechar" onClick={() => setBubble(false)}>
        <X size={14} />
      </button>
    </div>
  );
}
