/** Cookie consent for marketing measurement (Meta Pixel, PostHog on the public pages). Default: nothing loads. */
export const CONSENT_KEY = "inboxy_consent";
export type Consent = "granted" | "denied";

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Sends a conversion to Meta (standard events: Lead, CompleteRegistration, StartTrial) when the pixel is loaded,
 * which only happens after consent. Safe to call anywhere on the client.
 */
export function trackConversion(event: "Lead" | "CompleteRegistration" | "StartTrial", props?: Record<string, unknown>) {
  if (typeof window === "undefined" || readConsent() !== "granted") return;
  window.fbq?.("track", event, props);
}
