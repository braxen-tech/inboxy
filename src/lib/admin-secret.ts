import { safeEqual } from "@/infrastructure/adapters/payments/shared";

/** x-admin-secret check. Fails closed: an unset or short ADMIN_SECRET rejects every call; constant-time compare. */
export function verifyAdminSecret(request: Request, expected = process.env.ADMIN_SECRET?.trim() ?? ""): boolean {
  if (expected.length < 16) return false;
  return safeEqual(request.headers.get("x-admin-secret") ?? "", expected);
}
