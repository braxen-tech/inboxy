"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function CopyStoreLink({ url }: { url: string }) {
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
      {copied ? <Check /> : <Copy />} {copied ? "Copiado" : "Copiar link"}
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
  const [stats, setStats] = useState<Stats | null | "off">(null);
  useEffect(() => {
    fetch(`/api/store/analytics?orgSlug=${encodeURIComponent(orgSlug)}&days=7`)
      .then((r) => r.json())
      .then((j) => setStats(j.error ? "off" : j))
      .catch(() => setStats("off"));
  }, [orgSlug]);
  if (stats === "off") return null;
  const items = [
    { label: "Visitas", value: stats?.totalViews },
    { label: "Cliques em produtos", value: stats?.totalClicks },
    { label: "Taxa de clique", value: stats ? `${stats.ctr}%` : undefined },
  ];
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="font-semibold">Últimos 7 dias</p>
        <Link href={`/${orgSlug}/store/analytics`} className="text-sm font-medium text-primary hover:underline">
          Ver analytics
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
