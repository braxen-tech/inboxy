import posthog from "posthog-js";
import { getClientDeploymentEnvironment } from "@/lib/deployment-environment";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

/**
 * Starts PostHog in the browser (events, page views, masked session replay), once per page. The only place that
 * calls posthog.init: call it only after the visitor accepted cookies (lib/marketing-consent). Before that nothing
 * is sent and no PostHog cookie is written. Also exposes it as window.posthog for the store's click tracking.
 * Returns false when PostHog is not configured.
 */
export function startPostHog(): boolean {
  if (!KEY || typeof window === "undefined") return false;
  if ((posthog as { __loaded?: boolean }).__loaded) {
    posthog.opt_in_capturing();
  } else {
    // /ingest is proxied to PostHog (next.config.ts) and passes through on stores' own domains (lib/custom-domain).
    posthog.init(KEY, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      defaults: "2026-01-30",
      person_profiles: "identified_only",
      capture_pageview: true,
      capture_exceptions: process.env.NODE_ENV === "production",
      debug: process.env.NODE_ENV === "development",
      session_recording: { maskAllInputs: true, maskTextSelector: "[data-sensitive]" },
    });
    const env = getClientDeploymentEnvironment();
    posthog.register({ deployment_environment: env, $environment: env });
  }
  window.posthog = posthog;
  return true;
}

/** The visitor withdrew consent: stop capturing on this page and forget the cookie-based ids. */
export function stopPostHog() {
  if (typeof window === "undefined" || !(posthog as { __loaded?: boolean }).__loaded) return;
  posthog.opt_out_capturing();
  posthog.reset();
  window.posthog = undefined;
}
