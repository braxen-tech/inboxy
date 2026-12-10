"use client";

import { Fragment, useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, type Theme } from "@mui/material/styles";
import { Check, Info, Minus } from "lucide-react";
import { createCheckoutSessionAction } from "@/app/(dashboard)/[orgSlug]/billing/actions";
import {
  ANNUAL_MONTHS_CHARGED,
  PLAN_COMPARISON,
  CREATOR_PLAN_COMPARISON,
  PLANS,
  PLAN_COMPARISON_FOOTNOTE,
  TRIAL_DAYS,
  TRIAL_MESSAGE_QUOTA,
  type BillingInterval,
  type PlanComparisonValue,
  type PlanId,
} from "@/lib/plans";
import { useLocale, useTranslations } from "next-intl";
import { dataText } from "@/i18n/data-text";

export interface PlanCardData {
  id: PlanId;
  name: string;
  tagline: string;
  price: number;
  /** The company is subscribed to this plan right now. */
  isCurrent: boolean;
}

interface Props {
  orgSlug: string;
  plans: PlanCardData[];
  /** No active plan yet: every column is a "start trial" button. */
  needsBillingSetup: boolean;
  /** The company already used its free trial. */
  trialUsed: boolean;
  /** Billing interval of the current subscription, so the toggle starts there. */
  currentInterval?: BillingInterval | null;
  /** Pre-selected from the landing page (?plan=). */
  highlightPlan?: PlanId | null;
  /** Where the click came from, for the funnel. */
  source: "billing" | "onboarding";
}

const RECOMMENDED: PlanId = "professional";
/** Minimum widths: the table only scrolls sideways below ~780px (4 plans). */
const LABEL_COL = 180;
const PLAN_COL = 150;

function formatBrl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

function trialEndDate(locale: string): string {
  const end = new Date(Date.now() + TRIAL_DAYS * 86_400_000);
  return end.toLocaleDateString(locale === "en" ? "en-US" : "pt-BR", { day: "2-digit", month: "2-digit" });
}

function Cell({ value }: { value: PlanComparisonValue }) {
  const t = useTranslations("planCards");
  const locale = useLocale();
  if (value === true) {
    return (
      <Box component="span" sx={{ color: "success.main", display: "inline-flex" }} aria-label={t("included")}>
        <Check size={16} />
      </Box>
    );
  }
  if (value === false) {
    return (
      <Box component="span" sx={{ color: "text.disabled", display: "inline-flex" }} aria-label={t("notIncluded")}>
        <Minus size={16} />
      </Box>
    );
  }
  return (
    <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>
      {dataText(value, locale)}
    </Typography>
  );
}

/**
 * Plans side by side: price and button on top, then every feature on its own row, so what one plan has and
 * another doesn't is visible at a glance. Scrolls sideways on small screens with the feature names pinned.
 */
export function PlanCards({ orgSlug, plans, needsBillingSetup, trialUsed, currentInterval, highlightPlan, source }: Props) {
  const t = useTranslations("planCards");
  const locale = useLocale();
  const [interval, setInterval] = useState<BillingInterval>(currentInterval ?? "monthly");
  const [pendingPlan, setPendingPlan] = useState<PlanId | null>(null);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const featured = highlightPlan ?? (plans.every((p) => PLANS[p.id].audience === "creator") ? "creator_courses" : RECOMMENDED);
  const subscribed = !needsBillingSetup && plans.some((p) => p.isCurrent);

  function choose(planId: PlanId) {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
      posthog.capture("plan_selected", { org_slug: orgSlug, plan_id: planId, interval, source, change: subscribed });
    }
    setError(null);
    setPendingPlan(planId);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof createCheckoutSessionAction>>;
      try {
        r = await createCheckoutSessionAction(orgSlug, planId, interval);
      } catch {
        // Usually a page opened before a new version of the app went live: its server action no longer exists.
        setError(t("appUpdated"));
        setPendingPlan(null);
        window.setTimeout(() => window.location.reload(), 1200);
        return;
      }
      if ("error" in r && r.error) {
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(r.error), { org_slug: orgSlug, plan_id: planId });
        }
        setError(r.error);
        setPendingPlan(null);
        return;
      }
      if ("url" in r && r.url) window.location.href = r.url;
    });
  }

  function ctaLabel(plan: PlanCardData): string {
    if (pendingPlan === plan.id) return t("opening");
    if (subscribed) return t("changePlan");
    return trialUsed ? t("subscribe") : t("startFree");
  }

  const columnSx = (planId: PlanId) => (theme: Theme) =>
    planId === featured && !subscribed ? { bgcolor: alpha(theme.palette.primary.main, 0.06) } : {};
  const stickySx = { position: "sticky", left: 0, zIndex: 1, bgcolor: "background.paper" } as const;
  const cellSx = { px: 1.5, py: 1, borderBottom: 1, borderColor: "divider", textAlign: "center" } as const;
  const gridColumns = `minmax(${LABEL_COL}px, 1.5fr) repeat(${plans.length}, minmax(${PLAN_COL}px, 1fr))`;

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
        {/* The trial end date depends on the browser's clock and time zone. */}
        <Typography variant="body2" color="text.secondary" suppressHydrationWarning>
          {subscribed
            ? t("changeNote")
            : trialUsed
              ? t("cardNote")
              : t("trialNote", { days: TRIAL_DAYS, date: trialEndDate(locale) })}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={interval}
          onChange={(_, v: BillingInterval | null) => v && setInterval(v)}
          aria-label={t("billingPeriod")}
        >
          <ToggleButton value="monthly">{t("monthly")}</ToggleButton>
          <ToggleButton value="annual">{t("annual")}</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box sx={{ overflowX: "auto", border: 1, borderColor: "divider", borderRadius: 2 }}>
        <Box role="table" aria-label="Comparação de planos" sx={{ display: "grid", gridTemplateColumns: gridColumns, minWidth: LABEL_COL + plans.length * PLAN_COL }}>
          {/* Header: name, price and button per plan */}
          <Box role="columnheader" sx={{ ...stickySx, ...cellSx, textAlign: "left", display: "flex", alignItems: "flex-end", pb: 2 }}>
            <Typography variant="caption" color="text.secondary">
              {interval === "annual" ? t("perMonthAnnual") : t("perMonth")}
            </Typography>
          </Box>
          {plans.map((plan) => {
            const monthly = interval === "annual" ? (plan.price * ANNUAL_MONTHS_CHARGED) / 12 : plan.price;
            const isCurrentHere = plan.isCurrent && subscribed && (currentInterval ?? "monthly") === interval;
            return (
              <Box
                key={plan.id}
                role="columnheader"
                sx={[{ ...cellSx, display: "flex", flexDirection: "column", alignItems: "center", gap: 0.5, pt: 2, pb: 2 }, columnSx(plan.id)]}
              >
                <Typography component="span" sx={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>
                  {dataText(plan.name, locale)}
                </Typography>
                <Box sx={{ minHeight: 24, display: "flex", alignItems: "center" }}>
                  {plan.isCurrent && subscribed ? (
                    <Chip size="small" color="success" label={t("yourPlan")} />
                  ) : plan.id === featured ? (
                    <Chip size="small" color="primary" label={highlightPlan ? t("chosen") : t("popular")} />
                  ) : null}
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ minHeight: 36, lineHeight: 1.4 }}>
                  {dataText(plan.tagline, locale)}
                </Typography>
                <Typography sx={{ fontSize: 24, fontWeight: 800, fontFamily: "var(--font-bricolage), sans-serif", lineHeight: 1.1, mt: 0.5 }}>
                  {formatBrl(Math.round(monthly))}
                  <Typography component="span" variant="body2" color="text.secondary">
                    {t("perMonthSuffix")}
                  </Typography>
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {interval === "annual" ? t("perYear", { amount: formatBrl(plan.price * ANNUAL_MONTHS_CHARGED) }) : t("billedMonthly")}
                </Typography>
                {isCurrentHere ? (
                  <Button variant="outlined" size="small" fullWidth disabled sx={{ mt: 1 }}>
                    {t("currentPlan")}
                  </Button>
                ) : (
                  <Button
                    variant={plan.id === featured && !subscribed ? "contained" : "outlined"}
                    disabled={pendingPlan !== null}
                    onClick={() => choose(plan.id)}
                    size="small"
                    fullWidth
                    sx={{ mt: 1, whiteSpace: "nowrap" }}
                  >
                    {ctaLabel(plan)}
                  </Button>
                )}
              </Box>
            );
          })}

          {/* Feature rows */}
          {(plans.every((p) => PLANS[p.id].audience === "creator") ? CREATOR_PLAN_COMPARISON : PLAN_COMPARISON).map((group) => (
            <Fragment key={dataText(group.section, locale)}>
              <Box
                role="rowheader"
                sx={{
                  ...stickySx,
                  gridColumn: "1 / -1",
                  px: 2,
                  pt: 1.5,
                  pb: 0.5,
                  borderBottom: 1,
                  borderColor: "divider",
                  bgcolor: "action.hover",
                }}
              >
                <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: 0.6, lineHeight: 1.8 }}>
                  {dataText(group.section, locale)}
                </Typography>
              </Box>
              {group.rows.map((row) => (
                <Fragment key={row.label}>
                  <Box role="rowheader" sx={{ ...stickySx, ...cellSx, textAlign: "left" }}>
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                      <Typography sx={{ fontSize: 13.5 }}>{dataText(row.label, locale)}</Typography>
                      {row.hint && (
                        <Tooltip title={dataText(row.hint, locale)}>
                          <Box component="span" sx={{ color: "text.secondary", display: "inline-flex" }}>
                            <Info size={14} />
                          </Box>
                        </Tooltip>
                      )}
                    </Stack>
                  </Box>
                  {plans.map((plan) => (
                    <Box key={plan.id} role="cell" sx={[{ ...cellSx, display: "flex", alignItems: "center", justifyContent: "center" }, columnSx(plan.id)]}>
                      <Cell value={row.values[plan.id] ?? false} />
                    </Box>
                  ))}
                </Fragment>
              ))}
            </Fragment>
          ))}
        </Box>
      </Box>

      <Typography variant="caption" color="text.secondary">
        {plans.some((p) => p.id === "byok") ? dataText(PLAN_COMPARISON_FOOTNOTE, locale) : null}
        {!subscribed && !trialUsed
          ? ` ${t("trialQuota", { count: TRIAL_MESSAGE_QUOTA })}`
          : ""}
      </Typography>
    </Stack>
  );
}
