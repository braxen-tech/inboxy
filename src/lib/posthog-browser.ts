import posthog from "posthog-js";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

/**
 * Starts PostHog in the browser, once. Call only after the visitor accepted cookies (lib/marketing-consent).
 * Also exposes it as window.posthog for the store's click tracking. Returns false when PostHog is not configured.
 */
export function startPostHog(): boolean {
  if (!KEY || typeof window === "undefined") return false;
  if ((posthog as { __loaded?: boolean }).__loaded) posthog.opt_in_capturing();
  else posthog.init(KEY, { api_host: HOST, person_profiles: "identified_only", capture_pageview: true });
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
