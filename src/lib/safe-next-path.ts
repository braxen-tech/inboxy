/** A same-site path to send the person to after an auth step; anything else (other sites, "//x") is dropped. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}
