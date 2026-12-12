"use client";

import { useEffect } from "react";

interface StoreAnalyticsProps {
  orgId: string;
  orgSlug: string;
}

declare global {
  interface Window {
    posthog?: {
      capture: (event: string, properties?: Record<string, unknown>) => void;
    };
  }
}

export function StoreAnalytics({ orgId, orgSlug }: StoreAnalyticsProps) {
  // The PostHog snippet loads after hydration (next/script afterInteractive), so this effect usually runs first:
  // wait for it (up to 10 s) instead of silently dropping the visit.
  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      try {
        if (window.posthog) {
          window.posthog.capture("store_page_view", { org_id: orgId, org_slug: orgSlug });
          return;
        }
      } catch {
        return; // analytics should never break the page
      }
      if (++tries < 40) timer = setTimeout(send, 250);
    };
    send();
    return () => clearTimeout(timer);
  }, [orgId, orgSlug]);

  // Clicks on the buttons of an offer card and on social links (Analytics: clicks per item).
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target || !window.posthog) return;
      try {
        const social = target.closest<HTMLElement>("[data-track-social]");
        if (social) {
          window.posthog.capture("store_social_click", { org_id: orgId, org_slug: orgSlug, platform: social.dataset.trackSocial });
          return;
        }
        if (!target.closest("a, button")) return;
        const card = target.closest<HTMLElement>("[data-track-offer]");
        if (card) {
          window.posthog.capture("store_block_click", {
            org_id: orgId,
            org_slug: orgSlug,
            block_id: card.dataset.trackOffer,
            block_title: card.dataset.trackTitle,
            block_type: card.dataset.trackKind,
          });
        }
      } catch {
        // analytics should never break the page
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [orgId, orgSlug]);

  return null;
}
