import type { FeatureKey } from "@/lib/plan-features";
import type { Metadata } from "next";
import { getOrgBySlug } from "@/lib/get-org";
import { hasFeature } from "@/lib/plans";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { IntegrationCard } from "./integration-card";
import { GoogleCalendarForm } from "./google-calendar-form";
import { getCalendarConnection, rulesFromRow } from "@/application/services/scheduling";
import { StripeOnboarding } from "./stripe-onboarding";
import { PaymentProviderForm, type PaymentConnectionState } from "./payment-provider-form";
import { PAYMENT_PROVIDER_KINDS, type PaymentProviderKind } from "@/domain/ports";
import { PAYMENT_PROVIDER_LABELS } from "@/infrastructure/adapters/payment-provider-factory";
import { WebChatForm } from "./web-chat-form";
import { AiKeyForm } from "./ai-key-form";
import { AI_PROVIDER_LABEL, isAiProvider, mergeModelOptions, type AiProvider, type LiveModel } from "@/lib/ai-models";
import { getAppUrl } from "@/lib/app-url";
import {
  GmailConnectForm,
  MetaMessagingConnectForm,
  TelegramConnectForm,
  WhatsAppConnectForm,
} from "./channel-connect-forms";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { buildChannelWebhookUrl } from "@/application/use-cases/connect-channel";
import { hasAgentInstructions, isIntegrationsLocked } from "@/lib/onboarding";
import { getPlan } from "@/lib/plans";
import { IntegrationsLocked } from "./integrations-locked";
import { ApiKeysForm } from "./api-keys-form";
import { listApiKeys } from "@/application/services/api-keys";
import { PlugZap } from "lucide-react";
import { isComingSoon } from "@/lib/coming-soon";
import Button from "@mui/material/Button";
import { parseStorePage } from "@/lib/store-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("integrations");
  return { title: `${t("pageTitle")} · Inboxy` };
}

interface ConnectionRow {
  id: string;
  channel: "whatsapp_cloud" | "telegram" | "web" | "instagram" | "messenger" | "email";
  status: string;
  config: Record<string, string | null | undefined>;
  webhook_secret: string;
  last_error: string | null;
}

async function getChannelConnections(orgId: string): Promise<ConnectionRow[]> {
  // Returns [] until migration 00047 is applied.
  const { data } = await getAdminClient()
    .from("channel_connections")
    .select("id, channel, status, config, webhook_secret, last_error")
    .eq("organization_id", orgId);
  return (data as ConnectionRow[] | null) ?? [];
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4l-4.5 1.1z" stroke="#25D366" strokeWidth="2" strokeLinejoin="round" />
      <path d="M9 8.5c.3 2.6 2.4 4.9 5 5.5l1-1.2 2 1-.4 1.6c-3.8.3-8-3.5-8-7.6L10 7.4l1 2-1 1.1" fill="#25D366" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <path d="M21 4L3 11l6 2 2 6 3-4 5 4 2-15z" stroke="#229ED9" strokeWidth="2" strokeLinejoin="round" />
      <path d="M9 13l9-7" stroke="#229ED9" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="3" y="3" width="18" height="18" rx="5" stroke="#E1306C" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" stroke="#E1306C" strokeWidth="2" />
      <circle cx="17.5" cy="6.5" r="1.2" fill="#E1306C" />
    </svg>
  );
}

function MessengerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <path d="M12 3C7 3 3 6.7 3 11.3c0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.3 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3z" stroke="#0084FF" strokeWidth="2" strokeLinejoin="round" />
      <path d="M7.5 13.5l3-3.2 2 2 3.5-2.3-3 3.2-2-2-3.5 2.3z" fill="#0084FF" />
    </svg>
  );
}

function EmailIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="3" y="5" width="18" height="14" rx="2" stroke="#EA4335" strokeWidth="2" />
      <path d="M3.5 6.5L12 13l8.5-6.5" stroke="#EA4335" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ google?: string | string[]; gmail?: string | string[] }>;
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18" stroke="currentColor" strokeWidth="2" />
      <path d="M8 2v4M16 2v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="16" r="1.5" fill="currentColor" />
    </svg>
  );
}

function StripeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="2" y="5" width="20" height="14" rx="2" stroke="#635BFF" strokeWidth="2" />
      <path d="M6 12c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2z" fill="#635BFF" />
      <path d="M14 10h4M14 14h4" stroke="#635BFF" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function WebChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="2" y="3" width="20" height="15" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 21h8M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M7 9h10M7 12h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function AiIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M18 15l.8 2 2 .8-2 .7-.8 2-.8-2-2-.7 2-.8.8-2z" fill="currentColor" />
    </svg>
  );
}

function PaymentsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none">
      <rect x="2" y="5" width="20" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M2 10h20M6 15h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default async function IntegrationsPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { google, gmail } = await searchParams;
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) notFound();
  const [org, t] = await Promise.all([
    getOrgBySlug(orgSlug),
    getTranslations("integrations"),
  ]);
  if (!org) notFound();
  const has = (f: FeatureKey) => auth.org.features.includes(f);
  // Messaging channels (WhatsApp, Instagram...) vs only the chat on the company's page.
  const atendimento = has("whatsapp");
  const sells = has("digital_products") || has("courses") || has("mentoring") || has("store");

  const connections = await getChannelConnections(org.id);
  const wa = connections.find((c) => c.channel === "whatsapp_cloud");
  const tg = connections.find((c) => c.channel === "telegram");
  const isWaActive = wa?.status === "active";
  const isTgActive = tg?.status === "active";
  const ig = connections.find((c) => c.channel === "instagram");
  const fb = connections.find((c) => c.channel === "messenger");
  const mail = connections.find((c) => c.channel === "email");
  const isIgActive = ig?.status === "active";
  const isFbActive = fb?.status === "active";
  const isMailActive = mail?.status === "active";
  const web = connections.find((c) => c.channel === "web");
  const isWebActive = web?.status === "active";
  const webCfg = (web?.config ?? {}) as Record<string, unknown>;
  const storeAiOn = isWebActive && !!parseStorePage(org.store_page)?.assistant.enabled;

  const { data: payRows } = await getAdminClient()
    .from("payment_connections")
    .select("id, provider, status, metadata, is_default")
    .eq("organization_id", org.id)
    .neq("status", "disabled");
  const payments = new Map<PaymentProviderKind, PaymentConnectionState>(
    (payRows ?? []).map((r) => {
      const meta = (r.metadata ?? {}) as { mode?: "test" | "live"; accountName?: string | null };
      return [
        r.provider as PaymentProviderKind,
        { id: r.id as string, status: r.status as string, mode: meta.mode ?? null, accountName: meta.accountName ?? null, isDefault: !!r.is_default },
      ];
    }),
  );
  const paymentsAllowed = hasFeature(org, "chat_payments");

  const apiAllowed = hasFeature(org, "api_mcp");
  const apiKeys = atendimento && apiAllowed ? await listApiKeys(getAdminClient(), org.id) : [];

  const plan = getPlan(org.subscription_plan);
  const aiProvider: AiProvider | null = isAiProvider(org.ai_provider) && org.ai_api_key_enc ? org.ai_provider : null;
  const calendar = await getCalendarConnection(getAdminClient(), org.id);
  const isStripeActive = org.stripe_account_status === "active";
  // No customer should reach an AI that knows nothing: channels unlock once the AI has instructions.
  const locked =
    atendimento &&
    isIntegrationsLocked({
      hasInstructions: hasAgentInstructions(org),
      hasActiveChannel: connections.some((c) => c.status === "active"),
    });

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <Box>
        <Typography variant="h5">{t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("description")}
        </Typography>
      </Box>

      {locked && <IntegrationsLocked orgSlug={orgSlug} />}

      {atendimento && !locked && (
        <IntegrationSection title={t("conversations")} description={t("theChannelsWhereThe")}>
        <IntegrationCard
          name="WhatsApp"
          description={t("metaSOfficialApi")}
          summary={isWaActive ? (wa?.config.display_phone_number ?? t("connected")) : wa?.status === "error" ? t("errorReconnect") : t("pending")}
          icon={<WhatsAppIcon />}
          status={isWaActive ? "active" : "pending"}
        >
          <WhatsAppConnectForm
            orgSlug={orgSlug}
            isConnected={isWaActive}
            displayPhoneNumber={wa?.config.display_phone_number ?? null}
            savedPhoneNumberId={wa?.config.phone_number_id ?? ""}
            savedWabaId={wa?.config.waba_id ?? ""}
            webhookUrl={wa ? buildChannelWebhookUrl(wa.id) : null}
            verifyToken={wa?.webhook_secret ?? null}
            lastError={wa?.status === "error" ? wa.last_error : null}
          />
        </IntegrationCard>

        <IntegrationCard
          name="Telegram"
          description={t("serveCustomersThroughYour")}
          summary={isTgActive && tg?.config.bot_username ? `@${tg.config.bot_username}` : t("pending")}
          icon={<TelegramIcon />}
          status={isTgActive ? "active" : "pending"}
        >
          <TelegramConnectForm
            orgSlug={orgSlug}
            isConnected={isTgActive}
            botUsername={tg?.config.bot_username ?? null}
            lastError={tg?.last_error ?? null}
          />
        </IntegrationCard>

        <IntegrationCard
          name="Instagram Direct"
          comingSoon={isComingSoon("instagram") && !isIgActive}
          description={t("theAiRepliesTo")}
          summary={isIgActive ? (ig?.config.username ? `@${ig.config.username}` : "Conectado") : t("pending")}
          icon={<InstagramIcon />}
          status={isIgActive ? "active" : "pending"}
        >
          <MetaMessagingConnectForm
            orgSlug={orgSlug}
            channel="instagram"
            isConnected={isIgActive}
            accountName={ig?.config.username ? `@${ig.config.username}` : null}
            webhookUrl={ig && ig.status !== "disconnected" ? buildChannelWebhookUrl(ig.id) : null}
            verifyToken={ig && ig.status !== "disconnected" ? ig.webhook_secret : null}
          />
        </IntegrationCard>

        <IntegrationCard
          name="Messenger"
          comingSoon={isComingSoon("messenger") && !isFbActive}
          description={t("theAiRepliesTo2")}
          summary={isFbActive ? (fb?.config.page_name ?? t("connected")) : t("pending")}
          icon={<MessengerIcon />}
          status={isFbActive ? "active" : "pending"}
        >
          <MetaMessagingConnectForm
            orgSlug={orgSlug}
            channel="messenger"
            isConnected={isFbActive}
            accountName={fb?.config.page_name ?? null}
            webhookUrl={fb && fb.status !== "disconnected" ? buildChannelWebhookUrl(fb.id) : null}
            verifyToken={fb && fb.status !== "disconnected" ? fb.webhook_secret : null}
          />
        </IntegrationCard>

        <IntegrationCard
          name={t("eMailGmail")}
          comingSoon={isComingSoon("gmail") && !isMailActive}
          description={t("theAiRepliesTo3")}
          summary={isMailActive ? (mail?.config.email_address ?? t("connected")) : mail?.status === "error" ? "Reconectar" : t("pending")}
          icon={<EmailIcon />}
          status={isMailActive ? "active" : "pending"}
        >
          <GmailConnectForm
            orgSlug={orgSlug}
            isConnected={isMailActive}
            emailAddress={mail?.config.email_address ?? null}
            lastError={mail?.status === "error" ? (mail.last_error ?? t("theGmailConnectionStopped")) : null}
            result={typeof gmail === "string" ? gmail : null}
          />
        </IntegrationCard>

        <IntegrationCard
          name="Chat no site"
          description={t("aChatOnYour")}
          summary={isWebActive ? "Ativo" : t("pending")}
          icon={<WebChatIcon />}
          status={isWebActive ? "active" : "pending"}
        >
          <WebChatForm
            orgSlug={orgSlug}
            appUrl={getAppUrl().replace(/\/+$/, "")}
            settings={{
              active: isWebActive,
              publicKey: (webCfg.public_key as string | undefined) ?? null,
              title: (webCfg.title as string | undefined) ?? org.name ?? "",
              welcomeMessage: (webCfg.welcome_message as string | undefined) ?? t("hiHowCanI"),
              primaryColor: (webCfg.primary_color as string | undefined) ?? "#2B3BFF",
              position: webCfg.position === "left" ? "left" : "right",
              allowedOrigins: Array.isArray(webCfg.allowed_origins) ? (webCfg.allowed_origins as string[]) : [],
            }}
          />
        </IntegrationCard>
        </IntegrationSection>
      )}

      {!atendimento && has("web_chat") && (
        <IntegrationSection
          title={t("conversations")}
          description={t("whereTheAiTalks")}
        >
          <IntegrationCard
            name={t("aiInYourStore")}
            description={t("answersQuestionsAboutYour")}
            summary={storeAiOn ? t("activeInYourStore") : t("off")}
            icon={<WebChatIcon />}
            status={storeAiOn ? "active" : "pending"}
          >
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("theAiShowsUp")}
            </Typography>
            <Button variant="contained" color="secondary" href={`/editor/${orgSlug}?tab=ia`}>
              {storeAiOn ? t("adjustInTheEditor") : t("turnOnInThe")}
            </Button>
          </IntegrationCard>
          {[
            { name: "WhatsApp", description: t("theAiRepliesOn"), icon: <WhatsAppIcon /> },
            { name: "Instagram Direct", description: t("theAiRepliesTo4"), icon: <InstagramIcon /> },
            { name: "Messenger", description: t("theAiRepliesTo2"), icon: <MessengerIcon /> },
            { name: "Telegram", description: t("theAiRepliesIn"), icon: <TelegramIcon /> },
          ].map((c) => (
            <IntegrationCard key={c.name} name={c.name} description={c.description} summary="" icon={c.icon} status="pending" comingSoon>
              {null}
            </IntegrationCard>
          ))}
        </IntegrationSection>
      )}

      {has("chat_payments") && !locked && (
        <IntegrationSection
          title={t("paymentsInTheChat")}
          description={t("connectYourOwnAccount")}
        >
          {PAYMENT_PROVIDER_KINDS.map((kind) => {
            const conn = payments.get(kind) ?? null;
            const isActive = conn?.status === "active";
            return (
              <IntegrationCard
                key={kind}
                name={PAYMENT_PROVIDER_LABELS[kind]}
                description={t(`payDesc_${kind}`)}
                summary={isActive ? `${conn?.isDefault ? t("usedByAi") : t("connected")}${conn?.mode === "test" ? ` · ${t("test")}` : ""}` : t("pending")}
                icon={<PaymentsIcon />}
                status={isActive ? "active" : "pending"}
              >
                <PaymentProviderForm orgSlug={orgSlug} provider={kind} label={PAYMENT_PROVIDER_LABELS[kind]} connection={conn} allowed={paymentsAllowed} />
              </IntegrationCard>
            );
          })}
        </IntegrationSection>
      )}

      {!locked && (
        <IntegrationSection title={t("calendar")} description={t("soTheAiCan")}>
        <IntegrationCard
          name={t("googleCalendar")}
          description={t("aiBookingsStraightInto")}
          summary={
            calendar
              ? calendar.status === "error"
                ? "Reconectar"
                : (calendar.account_email ?? t("connected"))
              : t("pending")
          }
          icon={<CalendarIcon />}
          status={calendar?.status === "active" ? "active" : "pending"}
        >
          <GoogleCalendarForm
            orgSlug={orgSlug}
            flash={typeof google === "string" ? google : null}
            connection={
              calendar
                ? {
                    status: calendar.status,
                    accountEmail: calendar.account_email,
                    lastError: calendar.last_error,
                    rules: rulesFromRow(calendar),
                  }
                : null
            }
          />
        </IntegrationCard>
        </IntegrationSection>
      )}

      {/* The own AI key never talks to customers, so it isn't locked: on "Conecte sua IA" it comes first. */}
      {(
        <IntegrationSection title={t("artificialIntelligence")} description={t("optionalOnPlansWith")}>
        <IntegrationCard
          name={t("yourOwnAiOpenai")}
          description={t("useYourApiKey")}
          summary={
            aiProvider
              ? `${AI_PROVIDER_LABEL[aiProvider]} · ${org.model}${org.ai_key_status === "invalid" ? ` · ${t("keyRejected")}` : ""}`
              : plan.aiIncluded
                ? t("usingThePlatformS")
                : t("requiredOnYourPlan")
          }
          icon={<AiIcon />}
          status={aiProvider && org.ai_key_status !== "invalid" ? "active" : "pending"}
        >
          <AiKeyForm
            orgSlug={orgSlug}
            state={{
              provider: aiProvider,
              hint: org.ai_key_hint ?? null,
              status: org.ai_key_status === "invalid" ? "invalid" : aiProvider ? "active" : null,
              error: org.ai_key_error ?? null,
              model: org.model ?? "",
              options: aiProvider ? mergeModelOptions(aiProvider, (org.ai_models as LiveModel[] | null) ?? null) : [],
              fetchedAt: org.ai_models_fetched_at ?? null,
            }}
          />
        </IntegrationCard>
        </IntegrationSection>
      )}

      {atendimento && (
        <IntegrationSection
          title={t("claudeChatgptAndOther")}
          description={t("lookUpLeadsAnd")}
        >
          <IntegrationCard
            name={t("mcpConnection")}
            description={t("useInboxyInsideClaude")}
            summary={apiKeys.length ? t("activeKeys", { count: apiKeys.length }) : apiAllowed ? t("noKeysYet") : t("professionalPlanOrHigher")}
            icon={<PlugZap size={20} />}
            status={apiKeys.length ? "active" : "pending"}
          >
            <ApiKeysForm orgSlug={orgSlug} mcpUrl={`${getAppUrl()}/api/mcp`} keys={apiKeys} allowed={apiAllowed} />
          </IntegrationCard>
        </IntegrationSection>
      )}

      {sells && (
        <IntegrationSection title={t("creatorStore")} description={t("payoutsFromTheStore")}>
        <IntegrationCard
          name="Stripe"
          description={t("stripeDescription")}
          summary={
            isStripeActive
              ? t("stripeActive")
              : org.stripe_account_status === "onboarding"
                ? t("onboardingPending")
                : t("pending")
          }
          icon={<StripeIcon />}
          status={isStripeActive ? "active" : "pending"}
        >
          <StripeOnboarding
            orgSlug={orgSlug}
            stripeAccountId={org.stripe_account_id ?? null}
            stripeAccountStatus={org.stripe_account_status ?? "pending"}
            chargesEnabled={org.stripe_charges_enabled ?? false}
            payoutsEnabled={org.stripe_payouts_enabled ?? false}
          />
        </IntegrationCard>
        </IntegrationSection>
      )}
    </Box>
  );
}


/** A titled group of integration cards (conversations, payments, calendar, AI…). */
function IntegrationSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Box component="section" sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Box>
        <Typography variant="h6" sx={{ fontSize: 17 }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {description}
        </Typography>
      </Box>
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "1fr 1fr 1fr" } }}>{children}</Box>
    </Box>
  );
}
