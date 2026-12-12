import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, Download, ExternalLink, Pencil } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { pageChecklist, parseStorePage } from "@/lib/store-page";
import { resolvePageOffers } from "@/lib/store-page-offers";
import { loadOfferCatalog, loadStorePage } from "@/application/services/storefront";
import { siteUrl } from "@/lib/site-url";
import { storePublicUrl } from "@/lib/custom-domain";
import { activeStoreDomain } from "@/application/services/custom-domains";
import { CopyStoreLink, StoreStats } from "./overview-client";
import { StoreToggleButton } from "./store-toggle-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storeOverview");
  return { title: `${t("pageTitle")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** Store overview: is it online, what changed, what is missing, how it is doing, who subscribed. */
export default async function StoreOverviewPage({ params }: Props) {
  const t = await getTranslations("storeOverview");
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) notFound();

  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select(
      "id, slug, name, store_enabled, stripe_account_status, store_display_name, store_bio, store_photo_url, store_theme, store_sections, store_page, store_page_draft, store_page_published_at",
    )
    .eq("id", auth.org.id)
    .maybeSingle();
  if (!org) notFound();

  const page = await loadStorePage(db, org);
  const [catalog, { data: subscribers, count: subscriberCount }] = await Promise.all([
    loadOfferCatalog(db, org.id, page),
    db
      .from("store_subscribers")
      .select("email, created_at", { count: "exact" })
      .eq("organization_id", org.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const offersCount = Object.values(resolvePageOffers(page, catalog)).reduce((n, list) => n + list.length, 0);
  const draft = parseStorePage(org.store_page_draft);
  const unpublished = !!draft && JSON.stringify(draft) !== JSON.stringify(parseStorePage(org.store_page));
  const checklist = [
    ...pageChecklist(page, offersCount),
    { id: "stripe", label: "", done: org.stripe_account_status === "active", href: `/${orgSlug}/integrations` },
  ];
  const pending = checklist.filter((c) => !c.done);
  const ownDomain = auth.org.features.includes("custom_domain") ? await activeStoreDomain(db, org.id) : null;
  const url = storePublicUrl(org.slug, ownDomain, siteUrl());

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className={`size-2.5 rounded-full ${org.store_enabled ? "bg-green-500" : "bg-muted-foreground/40"}`} aria-hidden />
              <p className="font-semibold">{org.store_enabled ? t("live") : t("offline")}</p>
            </div>
            <p className="text-sm text-muted-foreground">
              {org.store_enabled ? t("liveHelp") : t("offlineHelp")}
            </p>
            {unpublished && (
              <p className="text-sm text-amber-700 dark:text-amber-400">{t("youHaveUnpublishedChanges")}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StoreToggleButton orgSlug={orgSlug} initialEnabled={!!org.store_enabled} />
            <Link href={`/editor/${orgSlug}`}>
              <Button>
                <Pencil /> {t("editPage")}
              </Button>
            </Link>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2 pl-3">
          <code className="min-w-0 flex-1 truncate text-sm">{url}</code>
          <CopyStoreLink url={url} />
          {org.store_enabled && (
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 text-sm font-medium text-primary hover:underline">
              Abrir <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      </Card>

      {pending.length > 0 && (
        <Card className="p-5">
          <p className="font-semibold">{t("getThePageReady")}</p>
          <p className="text-sm text-muted-foreground">
            {t("doneCount", { done: checklist.length - pending.length, total: checklist.length })}
          </p>
          <ul className="mt-3 space-y-2">
            {checklist.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                {c.done ? <CheckCircle2 className="size-4 text-green-600" /> : <Circle className="size-4 text-muted-foreground" />}
                {c.done ? (
                  <span className="text-muted-foreground line-through">{t(`check_${c.id}`)}</span>
                ) : (
                  <Link className="hover:underline" href={"href" in c && c.href ? c.href : `/editor/${orgSlug}?section=${c.id === "photo" || c.id === "headline" ? "hero" : c.id}`}>
                    {t(`check_${c.id}`)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <StoreStats orgSlug={orgSlug} />

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">{t("pageSubscribers")}</p>
            <p className="text-sm text-muted-foreground">
              {subscriberCount ? t("subscribers", { count: subscriberCount }) : t("noSubscribers")}
            </p>
          </div>
          {subscriberCount ? (
            <a href={`/api/store/subscribers?orgSlug=${encodeURIComponent(orgSlug)}`}>
              <Button variant="outline" size="sm">
                <Download /> {t("downloadCsv")}
              </Button>
            </a>
          ) : (
            <Link href={`/editor/${orgSlug}`}>
              <Button variant="outline" size="sm">
                {t("addSection")}
              </Button>
            </Link>
          )}
        </div>
        {!!subscribers?.length && (
          <ul className="mt-3 divide-y text-sm">
            {subscribers.map((s) => (
              <li key={s.email} className="flex justify-between gap-3 py-2">
                <span className="truncate">{s.email}</span>
                <span className="shrink-0 text-muted-foreground">{new Date(s.created_at).toLocaleDateString("pt-BR")}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
