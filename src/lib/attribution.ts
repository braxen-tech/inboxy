/**
 * First-touch marketing attribution (paid traffic): UTM tags and ad click ids from the landing URL are kept in a
 * cookie for 90 days and saved on the company when it signs up (organizations.signup_attribution).
 * Not personal data: only campaign identifiers, the landing path and the date.
 */
export const ATTRIBUTION_COOKIE = "inboxy_attribution";
export const ATTRIBUTION_MAX_AGE = 60 * 60 * 24 * 90;

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"] as const;
type Key = (typeof KEYS)[number];

export type Attribution = Partial<Record<Key, string>> & { landing: string; at: string };

/** Campaign data from a landing URL, or null when the visit carries none. */
export function attributionFromParams(params: URLSearchParams, landing: string, now = new Date()): Attribution | null {
  const out: Partial<Record<Key, string>> = {};
  for (const k of KEYS) {
    const v = params.get(k)?.trim();
    if (v) out[k] = v.slice(0, 200);
  }
  if (!Object.keys(out).length) return null;
  return { ...out, landing: landing.slice(0, 100), at: now.toISOString() };
}

/** Reads the cookie back; anything malformed is ignored. */
export function parseAttribution(raw: string | null | undefined): Attribution | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (typeof v !== "object" || !v || typeof v.landing !== "string" || typeof v.at !== "string") return null;
    const out: Attribution = { landing: v.landing.slice(0, 100), at: v.at.slice(0, 40) };
    for (const k of KEYS) if (typeof v[k] === "string") out[k] = (v[k] as string).slice(0, 200);
    return out;
  } catch {
    return null;
  }
}
