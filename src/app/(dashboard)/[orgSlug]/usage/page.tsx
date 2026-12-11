import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { getUsageSummary } from "@/application/services/usage-billing";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getPlan } from "@/lib/plans";
import { dataText } from "@/i18n/data-text";
import { pricingFromEnv, videoPriceBrl } from "@/lib/usage-billing";
import { AiOverageForm } from "./ai-overage-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("usage");
  return { title: `${t("title")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

function Meter(props: { value: number; max: number }) {
  const ratio = props.max > 0 ? props.value / props.max : props.value > 0 ? 1 : 0;
  return (
    <LinearProgress
      variant="determinate"
      value={Math.min(100, ratio * 100)}
      color={ratio >= 1 ? "warning" : "primary"}
      sx={{ height: 8, borderRadius: 4 }}
    />
  );
}

function Stat(props: { label: string; value: string; hint?: string }) {
  return (
    <Box>
      <Typography variant="body2" color="text.secondary">
        {props.label}
      </Typography>
      <Typography variant="h6" component="p" sx={{ fontWeight: 700 }}>
        {props.value}
      </Typography>
      {props.hint && (
        <Typography variant="caption" color="text.secondary">
          {props.hint}
        </Typography>
      )}
    </Box>
  );
}

export default async function UsagePage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) notFound();
  const [t, locale] = await Promise.all([getTranslations("usage"), getLocale()]);
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, subscription_plan, subscription_status, message_quota, feature_overrides, ai_overage_enabled, ai_overage_cap_brl")
    .eq("id", auth.org.id)
    .single();
  if (!org) notFound();

  const summary = await getUsageSummary(db, org);
  const plan = getPlan(org.subscription_plan);
  const pricing = pricingFromEnv();
  const money = (n: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "pt-BR", { style: "currency", currency: "BRL" }).format(n);
  const num = (n: number, digits = 0) => n.toLocaleString(locale === "en" ? "en-US" : "pt-BR", { maximumFractionDigits: digits });
  const hasVideo = auth.org.features.includes("courses") || auth.org.features.includes("live_lessons") || summary.video.usedBrl > 0;
  const trialing = org.subscription_status === "trialing";
  const goesUp = summary.projectedExtraBrl > 0;
  const line = (m: "stored" | "delivered" | "live") => summary.video.lines.find((l) => l.metric === m)!;

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">{t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("description")}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap", mb: 2 }}>
          <Typography variant="overline" color="text.secondary" sx={{ width: "100%", lineHeight: 1.5 }}>
            {t("nextInvoice")}
          </Typography>
          <Typography variant="h4" component="p" sx={{ fontWeight: 700 }}>
            {money(summary.planPriceBrl + summary.projectedExtraBrl)}
          </Typography>
          <Chip size="small" color={goesUp ? "warning" : "success"} label={goesUp ? t("invoiceGoesUp") : t("withinPlan")} />
        </Stack>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" } }}>
          <Stat label={t("planLabel", { plan: dataText(plan.name, locale) })} value={money(summary.planPriceBrl)} />
          <Stat label={t("extraSoFar")} value={money(summary.extraBrl)} />
          <Stat label={t("extraProjected")} value={money(summary.projectedExtraBrl)} hint={t("projectionHint")} />
        </Box>
      </Paper>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="h6">{t("aiTitle")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("aiDescription")}
        </Typography>
        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 1 }}>
          <Typography sx={{ fontWeight: 600 }}>{t("repliesUsed", { used: num(summary.ai.used), quota: num(summary.ai.quota) })}</Typography>
          {summary.ai.extraReplies > 0 && (
            <Typography color="warning.main" sx={{ fontWeight: 600 }}>
              {t("extraReplies", { count: num(summary.ai.extraReplies), amount: money(summary.ai.extraBrl) })}
            </Typography>
          )}
        </Stack>
        <Meter value={summary.ai.used} max={summary.ai.quota} />
        {summary.ai.used >= summary.ai.quota && !org.ai_overage_enabled && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            {t("aiHandedOver")}
          </Alert>
        )}
        <Box sx={{ mt: 2.5 }}>
          <AiOverageForm
            orgSlug={orgSlug}
            enabled={!!org.ai_overage_enabled}
            capBrl={org.ai_overage_cap_brl == null ? null : Number(org.ai_overage_cap_brl)}
            unitBrl={money(pricing.aiExtraReplyBrl)}
            disabled={trialing || !plan.aiIncluded}
          />
        </Box>
      </Paper>

      {hasVideo && (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6">{t("videoTitle")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {plan.videoCreditBrl > 0 ? t("videoDescriptionCredit", { credit: money(plan.videoCreditBrl) }) : t("videoDescriptionNoCredit")}
          </Typography>
          <Stack direction="row" sx={{ justifyContent: "space-between", mb: 1 }}>
            <Typography sx={{ fontWeight: 600 }}>
              {t("videoUsed", { used: money(summary.video.usedBrl), credit: money(summary.video.creditBrl) })}
            </Typography>
            {summary.video.extraBrl > 0 && (
              <Typography color="warning.main" sx={{ fontWeight: 600 }}>
                {t("videoExtra", { amount: money(summary.video.extraBrl) })}
              </Typography>
            )}
          </Stack>
          <Meter value={summary.video.usedBrl} max={summary.video.creditBrl} />

          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" }, mt: 3 }}>
            <Stat
              label={t("stored")}
              value={t("hours", { n: num(line("stored").quantity / 60, 1) })}
              hint={`${money(line("stored").amountBrl)} · ${t("perHourMonth", { price: money(videoPriceBrl("stored", pricing) * 60) })}`}
            />
            <Stat
              label={t("delivered")}
              value={t("minutes", { n: num(line("delivered").quantity) })}
              hint={`${money(line("delivered").amountBrl)} · ${t("perThousand", { price: money(videoPriceBrl("delivered", pricing) * 1000) })}`}
            />
            <Stat
              label={t("live")}
              value={t("minutes", { n: num(line("live").quantity) })}
              hint={`${money(line("live").amountBrl)} · ${t("perHour", { price: money(videoPriceBrl("live", pricing) * 60) })}`}
            />
          </Box>

          {summary.courses.length > 0 && (
            <Box sx={{ mt: 3, overflowX: "auto" }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("course")}</TableCell>
                    <TableCell align="right">{t("stored")}</TableCell>
                    <TableCell align="right">{t("delivered")}</TableCell>
                    <TableCell align="right">{t("live")}</TableCell>
                    <TableCell align="right">{t("amount")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {summary.courses.map((c) => (
                    <TableRow key={c.courseId}>
                      <TableCell>{c.title}</TableCell>
                      <TableCell align="right">{t("hours", { n: num(c.storedHours, 1) })}</TableCell>
                      <TableCell align="right">{t("minutes", { n: num(c.deliveredMinutes) })}</TableCell>
                      <TableCell align="right">{t("minutes", { n: num(c.liveMinutes) })}</TableCell>
                      <TableCell align="right">{money(c.amountBrl)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </Paper>
      )}

      <Typography variant="caption" color="text.secondary">
        {t("footnote")}
      </Typography>
    </Stack>
  );
}
