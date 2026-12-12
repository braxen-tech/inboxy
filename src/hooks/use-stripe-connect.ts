"use client";

import { useEffect, useMemo } from "react";
import { useTheme } from "next-themes";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js";
import { stripeConnectAppearance } from "@/lib/stripe-connect-appearance";

/**
 * One Stripe Connect instance per account (not per render), in the dashboard's colors. Switching light/dark
 * repaints the embedded components in place.
 */
export function useStripeConnect(
  orgSlug: string,
  stripeAccountId: string | null,
  components: Record<string, unknown>,
  enabled = true,
): StripeConnectInstance | null {
  const { resolvedTheme } = useTheme();
  const mode = resolvedTheme === "dark" ? "dark" : "light";
  const componentsKey = JSON.stringify(components);
  // Created once per account and component set; the theme is applied below without a new session.
  const instance = useMemo(
    () =>
      stripeAccountId && enabled
        ? loadConnectAndInitialize({
            publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "",
            fetchClientSecret: async () => {
              const res = await fetch("/api/account-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ orgSlug, components: JSON.parse(componentsKey) }),
              });
              const data = await res.json();
              return data.clientSecret;
            },
            appearance: stripeConnectAppearance("light"),
          })
        : null,
    [orgSlug, stripeAccountId, enabled, componentsKey],
  );

  useEffect(() => {
    instance?.update({ appearance: stripeConnectAppearance(mode) });
  }, [instance, mode]);

  return instance;
}
