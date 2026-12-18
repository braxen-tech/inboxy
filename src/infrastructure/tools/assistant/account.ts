import { z } from "zod/v4";
import { getMonthlyUsage } from "@/application/services/monthly-usage";
import { countAssistantQuestions } from "@/application/services/assistant/threads";
import { assistantMonthlyQuota, assistantPeriodStart } from "@/lib/assistant";
import { panelGuide } from "@/lib/assistant-guide";
import { FEATURES } from "@/lib/plan-features";
import { effectiveMessageQuota, PLANS, trialDaysLeft } from "@/lib/plans";
import { defineSkill, SkillError } from "./skill";

/** The account as a whole: plan, usage, integrations. Never reads credentials (no *_enc column is selected). */
export const getAccountOverview = defineSkill({
  name: "get_account_overview",
  description:
    "The company's account: plan and what it includes, trial, AI replies used this month vs. quota, assistant " +
    "questions used, team size, connected channels, calendar, payment providers, Stripe, knowledge base and how many " +
    "products/courses/services are registered. Use for 'what does my plan include', 'is WhatsApp connected', usage.",
  kind: "read",
  permission: "org.access",
  features: [],
  input: z.object({}),
  async execute(ctx) {
    const { db, actor } = ctx;
    const { data: org } = await db
      .from("organizations")
      .select("name, slug, subscription_plan, subscription_status, trial_ends_at, message_quota, feature_overrides, stripe_account_status, store_enabled, followup_enabled")
      .eq("id", actor.orgId)
      .maybeSingle();
    if (!org) throw new SkillError("Empresa não encontrada.");

    const count = (table: string) => db.from(table).select("id", { count: "exact", head: true }).eq("organization_id", actor.orgId);

    const [usage, questions, members, channels, calendar, payments, kbDocs, products, courses, services] = await Promise.all([
      getMonthlyUsage(db, actor.orgId),
      countAssistantQuestions(db, actor.orgId, assistantPeriodStart(ctx.now)),
      count("organization_members"),
      db.from("channel_connections").select("channel, status, last_error").eq("organization_id", actor.orgId),
      db.from("calendar_connections").select("provider, status").eq("organization_id", actor.orgId),
      db.from("payment_connections").select("provider, status, is_default").eq("organization_id", actor.orgId),
      count("kb_documents"),
      count("digital_products").is("archived_at", null),
      count("courses").is("archived_at", null),
      count("services"),
    ]);

    const plan = PLANS[actor.planId];
    return {
      company: { name: org.name, slug: org.slug },
      plan: {
        name: plan.name,
        priceBrlPerMonth: plan.price,
        status: org.subscription_status,
        trialDaysLeft: trialDaysLeft(org),
        includes: actor.features.map((f) => FEATURES[f]?.label ?? f),
      },
      usageThisMonth: {
        aiRepliesToCustomers: { used: usage.messagesOut, quota: effectiveMessageQuota(org) },
        assistantQuestions: { used: questions, quota: assistantMonthlyQuota(org) },
      },
      team: { members: Math.max(1, members.count ?? 0), maxMembers: plan.maxMembers },
      channels: (channels.data ?? []).map((c) => ({ channel: c.channel, status: c.status, hasError: !!c.last_error })),
      calendar: (calendar.data ?? []).map((c) => ({ provider: c.provider, status: c.status })),
      paymentProviders: (payments.data ?? []).map((p) => ({ provider: p.provider, status: p.status, isDefault: p.is_default })),
      stripe: org.stripe_account_status ?? "not_connected",
      store: { enabled: !!org.store_enabled },
      followup: { enabled: !!org.followup_enabled },
      knowledgeBaseDocuments: kbDocs.count ?? 0,
      catalog: { digitalProducts: products.count ?? 0, courses: courses.count ?? 0, services: services.count ?? 0 },
    };
  },
});

export const howTo = defineSkill({
  name: "how_to",
  description:
    "Guide to the Inboxy dashboard: where each thing is done and the steps, filtered by what the company's plan " +
    "includes. Use for 'how do I ...', 'where do I ...'. Returns relative links (append to the panel URL).",
  kind: "read",
  permission: "org.access",
  features: [],
  input: z.object({ topic: z.string().max(120).optional().describe("What the person wants to do, in their words") }),
  async execute(ctx, { topic }) {
    return { guide: panelGuide({ orgSlug: ctx.actor.orgSlug, features: ctx.actor.features, topic }) };
  },
});
