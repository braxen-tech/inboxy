"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { onConsentChange, readConsent, writeConsent, type Consent } from "@/lib/marketing-consent";
import { startPostHog, stopPostHog } from "@/lib/posthog-browser";

const PRIVACY_URL = "https://inboxy.braxentech.com/privacy";

/**
 * Cookie choice on a creator's store. PostHog (visits and clicks the creator sees in Analytics) starts only after
 * "Aceitar"; "Recusar" keeps it off. The footer "Cookies" link reopens it. Off in the editor preview.
 */
export function StoreCookieConsent({ disabled = false }: { disabled?: boolean }) {
  const t = useTranslations("storeCookies");
  // undefined until mounted (localStorage does not exist on the server): never flash the banner on SSR.
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);

  useEffect(() => {
    if (disabled || !process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    const c = readConsent();
    if (c === "granted") startPostHog();
    const id = requestAnimationFrame(() => setConsent(c));
    const off = onConsentChange((next) => {
      setConsent(next);
      if (next === "granted") startPostHog();
      if (next === "denied") stopPostHog();
    });
    return () => {
      cancelAnimationFrame(id);
      off();
    };
  }, [disabled]);

  if (disabled || consent !== null) return null;
  return (
    <div role="dialog" aria-label={t("label")} className="cs-cookies">
      <p>
        {t("text")}{" "}
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
          {t("privacy")}
        </a>
      </p>
      <div className="cs-cookies__actions">
        <button type="button" className="cs-btn cs-btn--ghost cs-btn--sm" onClick={() => writeConsent("denied")}>
          {t("decline")}
        </button>
        <button type="button" className="cs-btn cs-btn--primary cs-btn--sm" onClick={() => writeConsent("granted")}>
          {t("accept")}
        </button>
      </div>
    </div>
  );
}
