"use client";
import { useTranslations } from "next-intl";

import { useEffect, useState } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { onConsentChange, readConsent, trackConversion, writeConsent, type Consent } from "@/lib/marketing-consent";
import { startPostHog, stopPostHog } from "@/lib/posthog-browser";

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

let loaded = false;

/** Loads PostHog and the Meta Pixel once, after the visitor accepted. */
function loadTrackers() {
  startPostHog(); // safe to repeat: opts back in after a withdrawal
  if (loaded) return;
  loaded = true;
  if (PIXEL_ID && !window.fbq) {
    type Fbq = ((...a: unknown[]) => void) & { queue: unknown[][]; callMethod?: (...a: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown };
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.push = fbq;
    window.fbq = fbq;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
    window.fbq("init", PIXEL_ID);
    window.fbq("track", "PageView");
  }
}

/**
 * Measurement on the public pages: a consent banner (nothing loads until "Aceitar"), PageView, and Lead when a
 * signup button (data-track="lead") is clicked. `event` fires one conversion on mount (StartTrial after checkout).
 */
export function MarketingTracking({ banner = true, event }: { banner?: boolean; event?: "StartTrial" }) {
  const t = useTranslations("cookieBanner");
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);

  useEffect(() => {
    const c = readConsent();
    if (c === "granted") loadTrackers();
    if (event) trackConversion(event);
    // Read after mount: localStorage does not exist on the server.
    const id = requestAnimationFrame(() => setConsent(c));

    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-track='lead']");
      if (!el) return;
      const plan = el.dataset.plan;
      trackConversion("Lead", plan ? { content_name: plan } : undefined);
      if (readConsent() === "granted" && POSTHOG_KEY) posthog.capture("signup_cta_clicked", { plan, path: location.pathname });
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("click", onClick);
    };
  }, [event]);

  useEffect(
    () =>
      onConsentChange((c) => {
        setConsent(c);
        if (c === "granted") loadTrackers();
        if (c === "denied") stopPostHog();
      }),
    [],
  );

  function choose(c: Consent) {
    writeConsent(c);
  }

  if (!banner || consent !== null || (!PIXEL_ID && !POSTHOG_KEY)) return null;
  return (
    <div
      role="dialog"
      aria-label="Cookies"
      style={{
        position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 1000, maxWidth: 560, margin: "0 auto",
        display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 16,
        background: "#0e0e10", color: "#f2efea", font: "400 14px/1.45 var(--font-geist-sans), system-ui, sans-serif",
        boxShadow: "0 20px 40px -20px rgba(0,0,0,.5)",
      }}
    >
      <span style={{ flex: "1 1 260px" }}>
        {t("weUseCookiesTo")}{" "}
        <Link href="/privacy" style={{ color: "#ffd43b", textDecoration: "underline" }}>{t("privacyPolicy")}</Link>.
      </span>
      <span style={{ display: "flex", gap: 8 }}>
        <button type="button" onClick={() => choose("denied")} style={{ padding: "8px 14px", borderRadius: 99, border: "1px solid #55524c", background: "transparent", color: "inherit", cursor: "pointer" }}>
          {t("decline")}
        </button>
        <button type="button" onClick={() => choose("granted")} style={{ padding: "8px 14px", borderRadius: 99, border: 0, background: "#ffd43b", color: "#0e0e10", fontWeight: 600, cursor: "pointer" }}>
          {t("accept")}
        </button>
      </span>
    </div>
  );
}
