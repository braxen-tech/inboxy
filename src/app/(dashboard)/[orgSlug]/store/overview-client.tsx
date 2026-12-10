"use client";
import { useTranslations } from "next-intl";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function CopyStoreLink({ url }: { url: string }) {
  const t = useTranslations("storeOverviewClient");
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check /> : <Copy />} {copied ? "Copiado" : t("copyLink")}
    </Button>
  );
}

interface Stats {
  totalViews: number;
  totalClicks: number;
  ctr: number;
}

/** Last 7 days from the store analytics (PostHog). Hidden when analytics is not configured. */
export function StoreStats({ orgSlug }: { orgSlug: string }) {
  const t = useTranslations("storeOverviewClient");
  const [stats, setStats] = useState<Stats | null | "off">(null);
  useEffect(() => {
    fetch(`/api/store/analytics?orgSlug=${encodeURIComponent(orgSlug)}&days=7`)
      .then((r) => r.json())
      .then((j) => setStats(j.error ? "off" : j))
      .catch(() => setStats("off"));
  }, [orgSlug]);
  if (stats === "off") return null;
  const items = [
    { label: t("views"), value: stats?.totalViews },
    { label: t("productClicks"), value: stats?.totalClicks },
    { label: t("clickRate"), value: stats ? `${stats.ctr}%` : undefined },
  ];
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{t("last7Days")}</p>
        <Link href={`/${orgSlug}/store/analytics`} className="text-sm font-medium text-primary hover:underline">
          {t("viewAnalytics")}
        </Link>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{i.value ?? "–"}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
