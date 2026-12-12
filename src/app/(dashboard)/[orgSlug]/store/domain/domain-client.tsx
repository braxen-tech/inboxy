"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Copy, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeDomain } from "@/lib/custom-domain";
import type { StoreDomainRow } from "@/application/services/custom-domains";
import { checkDomain, connectDomain, removeDomain, type DomainActionResult } from "./actions";

const STATUS_STYLE: Record<StoreDomainRow["status"], string> = {
  active: "bg-green-500",
  pending: "bg-amber-500",
  error: "bg-red-500",
};

function CopyValue({ value }: { value: string }) {
  const t = useTranslations("storeDomain");
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={t("copy")}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  );
}

export function DomainClient({ orgSlug, initial }: { orgSlug: string; initial: StoreDomainRow | null }) {
  const t = useTranslations("storeDomain");
  const format = useFormatter();
  const [row, setRow] = useState(initial);
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [pending, start] = useTransition();

  function handle(res: DomainActionResult, after?: (row: StoreDomainRow | null) => void) {
    if (!res.ok) {
      setMessage({ tone: "error", text: t(`error_${res.error}`) });
      return;
    }
    setRow(res.row);
    after?.(res.row);
  }

  function onConnect(e: React.FormEvent) {
    e.preventDefault();
    const parsed = normalizeDomain(value);
    if (!parsed.ok) {
      setMessage({ tone: "error", text: t(`error_${parsed.error}`) });
      return;
    }
    setMessage(null);
    start(async () => handle(await connectDomain({ orgSlug, domain: parsed.domain }), () => setValue("")));
  }

  function onCheck() {
    setMessage(null);
    start(async () =>
      handle(await checkDomain({ orgSlug }), (next) =>
        setMessage(next?.status === "active" ? { tone: "ok", text: t("nowActive") } : { tone: "error", text: t("stillPending") }),
      ),
    );
  }

  function onRemove() {
    if (!row || !window.confirm(t("removeConfirm", { domain: row.domain }))) return;
    setMessage(null);
    start(async () => handle(await removeDomain({ orgSlug }), () => setMessage({ tone: "ok", text: t("removed") })));
  }

  const feedback = message && (
    <p role="status" className={`text-sm ${message.tone === "error" ? "text-destructive" : "text-green-700 dark:text-green-400"}`}>
      {message.text}
    </p>
  );

  if (!row) {
    return (
      <Card className="space-y-3 p-5">
        <form onSubmit={onConnect} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="custom-domain">{t("label")}</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="custom-domain"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={t("placeholder")}
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
                className="min-w-0 flex-1"
              />
              <Button type="submit" disabled={pending || !value.trim()}>
                {pending ? t("connecting") : t("connect")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("hint")}</p>
          </div>
        </form>
        {feedback}
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className={`size-2.5 rounded-full ${STATUS_STYLE[row.status]}`} aria-hidden />
            <p className="font-semibold break-all">{row.domain}</p>
            <span className="text-sm text-muted-foreground">· {t(`status_${row.status}`)}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {row.status === "active" ? t("activeText", { domain: row.domain }) : row.status === "error" ? t("errorText") : t("pendingText")}
          </p>
          {row.last_checked_at && (
            <p className="text-xs text-muted-foreground">
              {t("lastChecked", { when: format.relativeTime(new Date(row.last_checked_at)) })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {row.status === "active" && (
            <a href={`https://${row.domain}`} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm">
                <ExternalLink /> {t("open")}
              </Button>
            </a>
          )}
          {row.status !== "active" && (
            <Button variant="outline" size="sm" onClick={onCheck} disabled={pending}>
              <RefreshCw className={pending ? "animate-spin" : undefined} /> {pending ? t("checking") : t("check")}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onRemove} disabled={pending}>
            <Trash2 /> {t("remove")}
          </Button>
        </div>
      </div>

      {row.status !== "active" && row.dns_records.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("recordsTitle")}</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("colType")}</th>
                  <th className="px-3 py-2 font-medium">{t("colName")}</th>
                  <th className="px-3 py-2 font-medium">{t("colValue")}</th>
                </tr>
              </thead>
              <tbody>
                {row.dns_records.map((r) => (
                  <tr key={`${r.type}-${r.name}-${r.value}`} className="border-t">
                    <td className="px-3 py-2 font-mono">{r.type}</td>
                    <td className="px-3 py-2 font-mono">
                      <span className="inline-flex items-center gap-1">
                        {r.name} <CopyValue value={r.name} />
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono break-all">
                      <span className="inline-flex items-center gap-1">
                        {r.value} <CopyValue value={r.value} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {feedback}
    </Card>
  );
}
