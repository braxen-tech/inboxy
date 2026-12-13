/**
 * Cookie consent for measurement (Meta Pixel, PostHog) on every public page: the Inboxy site and the creators'
 * stores. Default: nothing loads until the visitor accepts. One key per browser and host (a store on its own
 * domain asks again, since storage is per origin).
 */
export const CONSENT_KEY = "inboxy_consent";
/** Fired on window after the choice changes (detail: the new Consent), and to reopen the banner (detail: null). */
export const CONSENT_EVENT = "inboxy:consent";
export type Consent = "granted" | "denied";

export function isConsent(v: unknown): v is Consent {
  return v === "granted" || v === "denied";
}

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return isConsent(v) ? v : null;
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

/** Saves the visitor's choice and tells the page (trackers load or stop, the banner closes). */
export function writeConsent(c: Consent) {
  try {
    localStorage.setItem(CONSENT_KEY, c);
  } catch {
    // private mode: the choice lasts only for this page
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: c }));
}

/** Reopens the banner so the visitor can change their mind (footer "Cookies" link). */
export function reopenConsent() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: null }));
}

/** Calls back with each change (a Consent) or a reopen request (null). Returns the unsubscribe. */
export function onConsentChange(cb: (c: Consent | null) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const d = (e as CustomEvent).detail;
    cb(isConsent(d) ? d : null);
  };
  window.addEventListener(CONSENT_EVENT, handler);
  return () => window.removeEventListener(CONSENT_EVENT, handler);
}
