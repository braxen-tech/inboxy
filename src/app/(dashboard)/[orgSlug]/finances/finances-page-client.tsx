"use client";

import { useTranslations } from "next-intl";
import {
  ConnectComponentsProvider,
  ConnectPayments,
  ConnectPayouts,
  ConnectBalances,
  ConnectNotificationBanner,
} from "@stripe/react-connect-js";
import { useStripeConnect } from "@/hooks/use-stripe-connect";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface FinancesPageClientProps {
  orgSlug: string;
  stripeAccountId: string | null;
  stripeAccountStatus: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
}

const FINANCE_COMPONENTS = {
  // Direct charges: refunds and disputes are the creator's, handled here or in their Stripe Dashboard.
  payments: { enabled: true, features: { refund_management: true, dispute_management: true, capture_payments: true } },
  payouts: { enabled: true },
  balances: { enabled: true },
  notification_banner: { enabled: true },
};

export function FinancesPageClient({
  orgSlug,
  stripeAccountId,
  stripeAccountStatus,
}: FinancesPageClientProps) {
  const t = useTranslations("finances");
  const stripeConnectInstance = useStripeConnect(orgSlug, stripeAccountId, FINANCE_COMPONENTS);

  if (!stripeAccountId || stripeAccountStatus === "pending") {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-muted-foreground">{t("description")}</p>
        </div>
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          {t("setupStripe")}
        </div>
      </div>
    );
  }

  if (!stripeConnectInstance) return null;

  return (
    <ConnectComponentsProvider connectInstance={stripeConnectInstance}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-muted-foreground">{t("description")}</p>
        </div>

        <ConnectNotificationBanner />

        <Card>
          <CardHeader>
            <CardTitle>{t("balance")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ConnectBalances />
          </CardContent>
        </Card>

        <Tabs defaultValue="payments">
          <TabsList>
            <TabsTrigger value="payments">{t("transactions")}</TabsTrigger>
            <TabsTrigger value="payouts">{t("revenue")}</TabsTrigger>
          </TabsList>
          <TabsContent value="payments" className="mt-4">
            <ConnectPayments />
          </TabsContent>
          <TabsContent value="payouts" className="mt-4">
            <ConnectPayouts />
          </TabsContent>
        </Tabs>
      </div>
    </ConnectComponentsProvider>
  );
}
