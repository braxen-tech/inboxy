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
import { AsaasPaymentsForm } from "./asaas-payments-form";
import { WebChatForm } from "./web-chat-form";
import { AiKeyForm } from "./ai-key-form";
import { AI_PROVIDER_LABEL, isAiProvider, mergeModelOptions, type AiProvider, type LiveModel } from "@/lib/ai-models";
import { getAppUrl } from "@/lib/app-url";
import { TelegramConnectForm, WhatsAppConnectForm } from "./channel-connect-forms";
import { requireOrgAdmin } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { buildChannelWebhookUrl } from "@/application/use-cases/connect-channel";
import { hasAgentInstructions, isIntegrationsLocked } from "@/lib/onboarding";
import { getPlan } from "@/lib/plans";
import { IntegrationsLocked } from "./integrations-locked";

interface ConnectionRow {
  id: string;
  channel: "whatsapp_cloud" | "telegram" | "web";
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

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ google?: string | string[] }>;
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
  const { google } = await searchParams;
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) notFound();
  const [org, t] = await Promise.all([
    getOrgBySlug(orgSlug),
    getTranslations("integrations"),
  ]);
  if (!org) notFound();
  const atendimento = auth.org.modules.includes("atendimento");
  const criador = auth.org.modules.includes("criador");

  const connections = await getChannelConnections(org.id);
  const wa = connections.find((c) => c.channel === "whatsapp_cloud");
  const tg = connections.find((c) => c.channel === "telegram");
  const isWaActive = wa?.status === "active";
  const isTgActive = tg?.status === "active";
  const web = connections.find((c) => c.channel === "web");
  const isWebActive = web?.status === "active";
  const webCfg = (web?.config ?? {}) as Record<string, unknown>;

  // Returns null until migration 00051 is applied.
  const { data: payConn } = await getAdminClient()
    .from("payment_connections")
    .select("id, status")
    .eq("organization_id", org.id)
    .eq("provider", "asaas")
    .maybeSingle();
  const isPayActive = payConn?.status === "active";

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

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "1fr 1fr 1fr" } }}>
        {atendimento && !locked && (
        <>
        <IntegrationCard
          name="WhatsApp"
          description="API oficial da Meta (WhatsApp Cloud API) com o agente de IA"
          summary={isWaActive ? (wa?.config.display_phone_number ?? "Conectado") : t("pending")}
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
          />
        </IntegrationCard>

        <IntegrationCard
          name="Telegram"
          description="Atenda pelo seu bot do Telegram com o agente de IA"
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
          name="Chat no site"
          description="Um chat no seu site com o mesmo agente de IA, copiando e colando um script"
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
              welcomeMessage: (webCfg.welcome_message as string | undefined) ?? "Olá! Como posso ajudar?",
              primaryColor: (webCfg.primary_color as string | undefined) ?? "#2B3BFF",
              position: webCfg.position === "left" ? "left" : "right",
              allowedOrigins: Array.isArray(webCfg.allowed_origins) ? (webCfg.allowed_origins as string[]) : [],
            }}
          />
        </IntegrationCard>

        <IntegrationCard
          name="Pagamentos (Asaas)"
          description="Cobre seus clientes pelo WhatsApp e Telegram com Pix, boleto ou cartão"
          summary={isPayActive ? "Ativo" : t("pending")}
          icon={<PaymentsIcon />}
          status={isPayActive ? "active" : "pending"}
        >
          {hasFeature(org, "chat_payments") ? (
            <AsaasPaymentsForm orgSlug={orgSlug} connection={payConn ?? null} />
          ) : (
            <Typography variant="body2" color="text.secondary">
              A cobrança pelo chat faz parte do plano Profissional ou superior. Troque de plano em Assinatura para liberar.
            </Typography>
          )}
        </IntegrationCard>
        </>
        )}

        {/* The own AI key never talks to customers, so it isn't locked: on "Conecte sua IA" it comes first. */}
        {atendimento && (
        <IntegrationCard
          name="IA própria (OpenAI / Anthropic)"
          description="Use sua chave de API: o consumo de tokens vai para a sua conta"
          summary={
            aiProvider
              ? `${AI_PROVIDER_LABEL[aiProvider]} · ${org.model}${org.ai_key_status === "invalid" ? " · chave recusada" : ""}`
              : plan.aiIncluded
                ? "Usando a IA da plataforma"
                : "Obrigatória no seu plano: conecte sua chave"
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
        )}

        {!locked && (
        <IntegrationCard
          name="Google Agenda"
          description="Agendamentos pela IA direto na agenda do Google da empresa, com vagas por horário"
          summary={
            calendar
              ? calendar.status === "error"
                ? "Reconectar"
                : (calendar.account_email ?? "Conectado")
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
        )}

        {criador && (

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
        )}
      </Box>
    </Box>
  );
}
