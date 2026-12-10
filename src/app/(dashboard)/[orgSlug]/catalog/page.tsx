import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getOrgBySlug } from "@/lib/get-org";
import { listCatalogItems, type CatalogItem } from "@/infrastructure/adapters/stripe/catalog-admin";
import { logger } from "@/lib/logger";
import { CatalogManager } from "./catalog-manager";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_catalog")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function CatalogPage({ params }: Props) {
  const t = await getTranslations("catalogPage");
  const { orgSlug } = await params;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const connected = org.stripe_account_status === "active" && !!org.stripe_account_id;

  let items: CatalogItem[] = [];
  let loadError = false;
  if (connected) {
    try {
      items = await listCatalogItems(org.stripe_account_id as string);
    } catch (err) {
      loadError = true;
      logger.error("Catalog list failed", { orgSlug, error: String(err) });
    }
  }

  return (
    <Stack spacing={3}>
      <div>
        <Typography variant="h5" component="h1">{t("catalog")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("productsAndPricesThe")}
        </Typography>
      </div>

      {!connected ? (
        <Alert
          severity="warning"
          action={
            <Button href={`/${orgSlug}/integrations`} color="inherit" size="small">
              {t("connect")}
            </Button>
          }
        >
          {t("connectStripeInIntegrations")}
        </Alert>
      ) : loadError ? (
        <Alert severity="error">{t("couldnTLoadProducts")}</Alert>
      ) : (
        <CatalogManager orgSlug={orgSlug} items={items} />
      )}
    </Stack>
  );
}
