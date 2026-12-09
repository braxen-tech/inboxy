/** Images the creator uploads for the store page (bucket "store-images", public, 5 MB). */
export const STORE_IMAGES_BUCKET = "store-images";
export const STORE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

export type StoreImageType = keyof typeof EXTENSIONS;

export function isStoreImageType(value: unknown): value is StoreImageType {
  return typeof value === "string" && Object.hasOwn(EXTENSIONS, value);
}

/** Storage path for a new upload: inside the company's folder, named by the server (never by the client). */
export function storeImagePath(orgId: string, contentType: StoreImageType, id: string): string {
  return `${orgId}/${id}.${EXTENSIONS[contentType]}`;
}
