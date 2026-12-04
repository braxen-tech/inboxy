import { createHash, randomBytes } from "node:crypto";

export const API_KEY_SCOPES = ["read", "write"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

const PREFIX = "ibx_";

/** New key: `ibx_` + 40 random hex chars. Only the hash is stored. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = `${PREFIX}${randomBytes(20).toString("hex")}`;
  return { key, prefix: key.slice(0, 12), hash: hashApiKey(key) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function looksLikeApiKey(value: string): boolean {
  return /^ibx_[0-9a-f]{40}$/.test(value);
}

/** "Authorization: Bearer ibx_…" (also accepts the bare key in x-api-key). */
export function readApiKey(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? "";
  const bearer = auth.match(/^Bearer\s+(\S+)$/i)?.[1];
  const key = (bearer ?? headers.get("x-api-key") ?? "").trim();
  return looksLikeApiKey(key) ? key : null;
}
