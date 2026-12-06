/** Escapes text placed inside HTML (e-mails). Names and titles come from customers and companies. */
export function escapeHtml(value: string | null | undefined): string {
  return (value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A file extension safe to use in a storage path ("png", "pdf"); falls back when the name has none or is odd. */
export function safeExtension(filename: string, fallback: string): string {
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : fallback;
}

/** A file name safe as the last segment of a storage path: no slashes, dots-only or control characters. */
export function safeFileName(filename: string, fallback = "arquivo"): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").replace(/^\.+/, "").trim().slice(0, 150);
  return cleaned || fallback;
}
