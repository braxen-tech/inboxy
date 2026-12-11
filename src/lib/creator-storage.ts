/**
 * Storage paths a company may point its products at. Uploads are issued as `<orgId>/<uuid>/<file>`; a path from the
 * browser is trusted only when it sits under the company's own folder and cannot climb out of it.
 */
export function isOrgStoragePath(path: string, orgId: string): boolean {
  if (!orgId || !path.startsWith(`${orgId}/`)) return false;
  const rest = path.slice(orgId.length + 1);
  if (!rest || rest.endsWith("/")) return false;
  return !rest.split("/").some((part) => part === "" || part === "." || part === "..");
}

/** `<folder>/<name>` → folder and file name, as Storage `list(folder, { search: name })` needs them. */
export function splitStoragePath(path: string): { folder: string; name: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { folder: "", name: path } : { folder: path.slice(0, i), name: path.slice(i + 1) };
}
