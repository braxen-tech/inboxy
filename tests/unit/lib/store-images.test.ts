import { describe, expect, it } from "vitest";
import { isStoreImageType, storeImagePath } from "@/lib/store-images";

describe("store image uploads", () => {
  it("accepts only image types the bucket allows", () => {
    expect(isStoreImageType("image/webp")).toBe(true);
    expect(isStoreImageType("image/svg+xml")).toBe(false);
    expect(isStoreImageType("text/html")).toBe(false);
    expect(isStoreImageType("toString")).toBe(false);
  });

  it("names the file on the server, inside the company's folder", () => {
    expect(storeImagePath("org-1", "image/jpeg", "abc")).toBe("org-1/abc.jpg");
  });
});
