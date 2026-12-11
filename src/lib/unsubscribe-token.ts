import { createHmac, timingSafeEqual } from "node:crypto";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Signed unsubscribe token for (company, e-mail), so the link can't be used to unsubscribe someone else. */
export function unsubscribeToken(orgId: string, email: string, secret: string): string {
  return createHmac("sha256", secret).update(`${orgId}:${normalizeEmail(email)}`).digest("base64url").slice(0, 32);
}

export function isValidUnsubscribeToken(orgId: string, email: string, token: string, secret: string): boolean {
  const expected = Buffer.from(unsubscribeToken(orgId, email, secret));
  const got = Buffer.from(token);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
