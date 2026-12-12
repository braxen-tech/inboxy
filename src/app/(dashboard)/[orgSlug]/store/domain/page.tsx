import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Globe } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { vercelDomainsConfig } from "@/infrastructure/adapters/vercel/domains-client";
import { getStoreDomain } from "@/application/services/custom-domains";
import { DomainClient } from "./domain-client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storeDomain");
  return { title: `${t("pageTitle")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** The company's own domain for its page: connect, see the DNS records to add, check, remove. */
export default async function StoreDomainPage({ params }: Props) {
  const t = await getTranslations("storeDomain");
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) notFound();

  const allowed = auth.org.features.includes("custom_domain");
  const row = await getStoreDomain(getAdminClient(), auth.org.id);

  return (
    <div className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Globe className="size-5" aria-hidden /> {t("pageTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {!allowed && !row ? (
        <Card className="p-6">
          <p className="font-semibold">{t("upgradeTitle")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("upgradeText")}</p>
          <Link href={`/${orgSlug}/billing`}>
            <Button className="mt-4">{t("upgrade")}</Button>
          </Link>
        </Card>
      ) : !vercelDomainsConfig() ? (
        <Card className="p-6 text-sm text-muted-foreground">{t("unavailable")}</Card>
      ) : (
        <DomainClient orgSlug={orgSlug} initial={row} />
      )}
    </div>
  );
}
