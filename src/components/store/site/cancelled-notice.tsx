"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

/**
 * "Payment cancelled" notice shown when checkout sends the buyer back with `?cancelado=1`. Read in the browser so
 * the store home stays statically cached (reading searchParams on the server would render it on every request).
 */
export function CancelledNotice() {
  const t = useTranslations("storeSite");
  const params = useSearchParams();
  if (params.get("cancelado") !== "1") return null;
  return (
    <div className="cs-notice" role="status">
      {t("paymentCancelled")}
    </div>
  );
}
