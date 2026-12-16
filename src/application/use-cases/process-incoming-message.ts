import { loadStoreAssistantContext } from "@/application/services/store-assistant";
import { orgAiCredentials } from "@/infrastructure/adapters/ai/language-model";
import { parseLeadCapture } from "@/lib/lead-capture";
import { isAuthErrorMessage } from "@/lib/ai-models";
import { describeAiError } from "@/lib/ai-error-message";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentRunner, CalendarContext, MessagingChannel, NativeChannelKind, PaymentContext, ToolRegistry } from "@/domain/ports";
import type { SecretStore } from "@/domain/ports";
import type { MessageId, ConversationId } from "@/domain/value-objects";
import { toOrgId, toCorrelationId } from "@/domain/value-objects";
import { acquireConversationLock, releaseConversationLock } from "../services/conversation-lock";
import { getMonthlyUsage } from "../services/monthly-usage";
import { aiMayExceedQuota, pricingFromEnv } from "@/lib/usage-billing";
import { notifyQuotaExceeded } from "../services/quota-notification";
import { incrementUsage } from "../services/usage-tracker";
import { needsBillingSetup } from "@/lib/billing-setup";
import { isBotQueueStatus } from "@/lib/conversation-status";
import { isChatPaymentsReady } from "@/application/services/chat-payments";
import { calendarContextFromRow, getCalendarConnection, listSchedulableServices } from "@/application/services/scheduling";
import {
  QUOTA_HANDOFF_MESSAGE,
  resolveEnabledToolsForOrg,
  HANDOFF_TOOL,
  effectiveMessageQuota,
  isMissingOwnAiKey,
} from "@/lib/plans";
import { handoffConversationToHuman } from "@/application/services/conversation-handoff";
import { sendToConversation, type SendableConversation } from "@/application/services/conversation-sender";
import { listAssignableMembers } from "@/application/services/team";
import { HISTORY_FETCH_LIMIT, selectHistoryWindow, type HistoryRow } from "@/application/services/agent-history";
import { loadPromptKnowledge } from "@/application/services/inline-knowledge";
import { logger } from "@/lib/logger";
import { captureServerEvent, captureServerException } from "@/lib/posthog-server";
import {
  reportAgentRunFailed,
  reportMessageSendFailed,
  reportPipelineAbort,
} from "@/lib/operational-telemetry";

const BILLING_ACTIVE_STATUSES = new Set(["active", "trialing"]);
const CALENDAR_TOOLS = new Set(["check_calendar_availability", "book_calendar_appointment"]);

async function orgHasReadyKbDocuments(db: SupabaseClient, orgId: string): Promise<boolean> {
  const { count, error } = await db
    .from("kb_documents")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("status", "ready");

  if (error) {
    logger.warn("Failed to check KB documents", { orgId, error: error.message });
    return false;
  }

  return (count ?? 0) > 0;
}

interface Deps {
  db: SupabaseClient;
  agentRunner: AgentRunner;
  resolveChannel: (kind: NativeChannelKind) => MessagingChannel;
  toolRegistry: ToolRegistry;
  secretStore: SecretStore;
}

interface Input {
  orgId: string;
  conversationId: string;
  messageId: string;
  correlationId: string;
  /** Last workflow attempt: escalate to a human instead of throwing for another retry. */
  isFinalAttempt?: boolean;
}

/** Thrown so the workflow step retries (transient failure before the final attempt). */
export class RetryableProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableProcessingError";
  }
}

export const AGENT_FAILURE_CUSTOMER_MESSAGE =
  "Recebemos sua mensagem! Um de nossos atendentes vai continuar o atendimento em instantes. 🙂";

/** Runs the AI for one inbound message of a native channel conversation (WhatsApp, Telegram, site, Instagram, Messenger, e-mail). */
export async function processIncomingMessage(deps: Deps, input: Input): Promise<void> {
  const { db, agentRunner, toolRegistry, secretStore } = deps;
  const { orgId, conversationId, messageId, correlationId } = input;
  const ctx = { correlationId, orgId, conversationId };

  const locked = await acquireConversationLock(db, conversationId, correlationId);
  if (!locked) {
    // The workflow already serializes per conversation (agent-run-lock); a held lock is usually stale.
    // Retry instead of dropping the customer's message; on the last attempt, proceed anyway.
    if (!input.isFinalAttempt) {
      throw new RetryableProcessingError("Conversation locked by another run");
    }
    logger.warn("Conversation lock still held on final attempt, proceeding", ctx);
  }

  try {
    const { data: org } = await db.from("organizations").select("*").eq("id", orgId).single();
    if (!org) {
      logger.warn("Org not found", ctx);
      return;
    }

    // Platform admin control: suspended or removed companies get no automatic replies.
    if (org.suspended_at || org.deleted_at) {
      reportPipelineAbort("organization_suspended", ctx);
      return;
    }

    if (needsBillingSetup(org)) {
      reportPipelineAbort("billing_setup_incomplete", ctx);
      return;
    }

    const { data: conversation } = await db
      .from("conversations")
      .select("*, contacts(*)")
      .eq("id", conversationId)
      .single();

    if (!conversation) {
      logger.error("Conversation not found", ctx);
      return;
    }

    if (!conversation.channel_connection_id || !conversation.external_contact_id) {
      reportPipelineAbort("conversation_without_channel", ctx);
      return;
    }

    if (!isBotQueueStatus(conversation.status)) {
      logger.info("Conversation not in bot queue, skipping", { ...ctx, status: conversation.status });
      return;
    }

    const subscriptionStatus = org.subscription_status ?? "incomplete";
    if (!BILLING_ACTIVE_STATUSES.has(subscriptionStatus)) {
      reportPipelineAbort("subscription_inactive", { ...ctx, subscriptionStatus });
      return;
    }

    const sendDeps = { db, secretStore, resolveChannel: deps.resolveChannel };
    const sendable = conversation as SendableConversation;

    if (isMissingOwnAiKey(org)) {
      await handoffConversationToHuman({ db, orgId, conversationId, logContext: { ...ctx, trigger: "own_ai_key_missing" } });
      const keySend = await sendToConversation(sendDeps, sendable, QUOTA_HANDOFF_MESSAGE);
      if (!keySend.ok) reportMessageSendFailed(ctx, { code: "API_ERROR", message: keySend.message });
      reportPipelineAbort("own_ai_key_missing", ctx);
      return;
    }

    const messageQuota = effectiveMessageQuota(org);
    const monthlyUsage = await getMonthlyUsage(db, orgId);
    // Past the plan: hand over to the team, unless the company chose to keep the AI on and pay the extra
    // replies (never during the trial).
    const trialing = org.subscription_status === "trialing";
    if (
      monthlyUsage.messagesOut >= messageQuota &&
      (trialing || !aiMayExceedQuota(org, monthlyUsage.messagesOut, messageQuota, pricingFromEnv()))
    ) {
      await handoffConversationToHuman({ db, orgId, conversationId, logContext: { ...ctx, trigger: "quota" } });
      const quotaSend = await sendToConversation(sendDeps, sendable, QUOTA_HANDOFF_MESSAGE);
      if (!quotaSend.ok) reportMessageSendFailed(ctx, { code: "API_ERROR", message: quotaSend.message });
      await notifyQuotaExceeded(db, orgId, org.owner_user_id, {
        messagesOut: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      logger.warn("Quota exceeded, switching to open (human)", {
        ...ctx,
        messagesOut: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      captureServerEvent("quota_exceeded_handoff", { ...ctx, messages_out: monthlyUsage.messagesOut, quota: messageQuota });
      return;
    }

    // Newest first from the DB, then a size-bounded window in chronological order
    // (see agent-history.ts: long conversations never exceed the context budget; notes are excluded).
    const { data: recentMessages } = await db
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_FETCH_LIMIT);
    const messages = selectHistoryWindow((recentMessages ?? []) as (HistoryRow & Record<string, unknown>)[]);

    const history = messages.map((m: Record<string, unknown>) => ({
      id: m.id as MessageId,
      organizationId: toOrgId(m.organization_id as string),
      conversationId: m.conversation_id as ConversationId,
      direction: m.direction as "inbound" | "outbound",
      content: m.content as string,
      externalMessageId: m.external_message_id as string | null,
      status: m.status as "received" | "processing" | "replied" | "failed",
      aiMetadata: m.ai_metadata as Record<string, unknown> | null,
      correlationId: m.correlation_id ? toCorrelationId(m.correlation_id as string) : null,
      createdAt: new Date(m.created_at as string),
    }));

    // Messages sent in quick succession: an earlier job (or a human) already replied after this one arrived.
    if (history.at(-1)?.direction === "outbound") {
      logger.info("Already answered by a newer reply, skipping", ctx);
      await db.from("messages").update({ status: "replied" }).eq("id", messageId);
      return;
    }

    // A bad credential must not take the whole conversation down: answer without scheduling.
    const calendarCtx: CalendarContext | undefined =
      calendarContextFromRow(await getCalendarConnection(db, orgId), secretStore) ?? undefined;
    if (calendarCtx) calendarCtx.services = await listSchedulableServices(db, orgId);

    const enabledToolNames = resolveEnabledToolsForOrg({
      ...org,
      calendarReady: !!calendarCtx,
      hasKbDocuments: await orgHasReadyKbDocuments(db, orgId),
      chatPaymentsReady: await isChatPaymentsReady(db, orgId),
    });

    const tools = toolRegistry
      .getToolsForOrg(toOrgId(orgId), enabledToolNames)
      .filter((t) => calendarCtx || !CALENDAR_TOOLS.has(t.name));

    let paymentCtx: PaymentContext | undefined;
    if (org.stripe_account_status === "active" && org.stripe_account_id) {
      paymentCtx = { stripeAccountId: org.stripe_account_id };
    }

    // People the AI may route a handoff to (prompt rules like "financeiro → Ana").
    const availableAgents = enabledToolNames.includes(HANDOFF_TOOL)
      ? (await listAssignableMembers(db, orgId, org.owner_user_id)).map((m) => ({ name: m.name }))
      : [];

    const toolContext = {
      orgId: toOrgId(orgId),
      contactPhone: conversation.contacts?.phone ?? "",
      conversationId,
      localContactId: conversation.contacts?.id as string | undefined,
      calendar: calendarCtx,
      payment: paymentCtx,
    };

    logger.info("Running agent", {
      ...ctx,
      toolCount: tools.length,
      toolNames: tools.map((t) => t.name),
      calendarEnabled: !!calendarCtx,
      historyLength: history.length,
    });

    // Creator stores: the AI knows the live catalog (prices, links, course contents) and the store's FAQ.
    const store = await loadStoreAssistantContext(db, org);
    const systemPrompt = store && !org.system_prompt?.trim() ? store.prompt : org.system_prompt;
    // A long written knowledge base goes in part once its searchable copy is ready (see inline-knowledge.ts).
    const ownKnowledge = await loadPromptKnowledge(db, orgId, org.knowledge_base, tools.some((t) => t.name === "lookup_knowledge"));
    const knowledgeBase = [ownKnowledge, store?.knowledge].filter((k) => k && String(k).trim()).join("\n\n");

    const aiCredentials = orgAiCredentials(org);
    let keyRejected = false;
    const agentResult = await agentRunner.run({
      systemPrompt,
      knowledgeBase,
      history,
      tools,
      toolContext,
      orgId: toOrgId(orgId),
      model: org.model,
      ai: aiCredentials,
      language: org.language,
      availableAgents,
      paymentRules: org.payment_rules ?? null,
      leadCapture: parseLeadCapture(org.lead_capture),
      channel: conversation.channel ?? null,
      businessName: org.name ?? null,
    });

    if (!agentResult.ok) {
      reportAgentRunFailed(ctx, agentResult.error, org.model);
      if (aiCredentials && isAuthErrorMessage(agentResult.error.message)) {
        // The company's own key was rejected: retrying won't help. Flag it in Integrations.
        await db
          .from("organizations")
          .update({ ai_key_status: "invalid", ai_key_error: agentResult.error.message.slice(0, 300) })
          .eq("id", orgId);
        keyRejected = true;
      }
      if (!input.isFinalAttempt && !keyRejected) {
        // Transient (rate limit, timeout, provider error): let the workflow step retry.
        throw new RetryableProcessingError(`Agent run failed: ${agentResult.error.code}`);
      }
      await db.from("messages").update({ status: "failed" }).eq("id", messageId);
      // Never leave the customer in silence: human queue + internal note + a short message.
      await escalateAfterAgentFailure(
        { db, sendDeps, sendable },
        { ctx, reason: describeAiError(`${agentResult.error.code}: ${agentResult.error.message}`) },
      );
      return;
    }

    const { reply, inputTokens, outputTokens } = agentResult.value;
    if (!reply || reply.trim().length === 0) {
      // Not retried: the run may already have used tools (booking, payment link), so a rerun could repeat them.
      reportPipelineAbort("empty_reply", ctx, "error");
      await db.from("messages").update({ status: "failed" }).eq("id", messageId);
      await escalateAfterAgentFailure({ db, sendDeps, sendable }, { ctx, reason: "Ela não gerou nenhuma resposta." });
      return;
    }

    // The HTTP adapters already retry network errors and 5xx; what is left won't fix itself on a rerun.
    const sent = await sendToConversation(sendDeps, sendable, reply);
    if (!sent.ok) {
      reportMessageSendFailed(ctx, { code: sent.code, message: sent.message });
      await db.from("messages").update({ status: "failed" }).eq("id", messageId);
      await escalateAfterAgentFailure(
        { db, sendDeps, sendable },
        { ctx, reason: `envio falhou: ${sent.message}`, undeliveredReply: reply, notifyCustomer: false },
      );
      return;
    }

    await recordReply(db, {
      orgId,
      conversationId,
      messageId,
      correlationId,
      reply,
      externalMessageId: sent.externalMessageId,
      aiMetadata: {
        inputTokens,
        outputTokens,
        cacheReadTokens: agentResult.value.cacheReadTokens,
        cacheCreationTokens: agentResult.value.cacheCreationTokens,
        channel: conversation.channel,
      },
    });
  } finally {
    if (locked) await releaseConversationLock(db, conversationId);
  }
}

/** Final-attempt fallback when the AI could not produce a reply. */
async function escalateAfterAgentFailure(
  deps: {
    db: SupabaseClient;
    sendDeps: Parameters<typeof sendToConversation>[0];
    sendable: SendableConversation;
  },
  p: {
    ctx: { orgId: string; conversationId: string; correlationId: string };
    reason: string;
    /** The AI's answer that could not be delivered: kept in the note so a person can send it. */
    undeliveredReply?: string;
    /** False when the channel itself is failing: another send would fail the same way. */
    notifyCustomer?: boolean;
  },
): Promise<void> {
  const { db, sendDeps, sendable } = deps;
  const { ctx } = p;
  try {
    await handoffConversationToHuman({
      db,
      orgId: ctx.orgId,
      conversationId: ctx.conversationId,
      logContext: { ...ctx, trigger: "agent_failure" },
    });

    await db.from("messages").insert({
      organization_id: ctx.orgId,
      conversation_id: ctx.conversationId,
      direction: "outbound",
      content: p.undeliveredReply
        ? `🤖 A IA respondeu, mas a mensagem não chegou ao cliente (${p.reason.slice(0, 200)}). Conversa enviada para atendimento humano. Resposta que a IA tentou enviar:\n\n${p.undeliveredReply.slice(0, 3000)}`
        : `🤖 A IA não conseguiu responder esta mensagem. ${p.reason.slice(0, 200)} Conversa enviada para atendimento humano.`,
      status: "replied",
      sender_type: "system",
      is_internal_note: true,
    });

    if (p.notifyCustomer === false) return;
    const sent = await sendToConversation(sendDeps, sendable, AGENT_FAILURE_CUSTOMER_MESSAGE);
    if (sent.ok) {
      await db.from("messages").insert({
        organization_id: ctx.orgId,
        conversation_id: ctx.conversationId,
        direction: "outbound",
        content: AGENT_FAILURE_CUSTOMER_MESSAGE,
        external_message_id: sent.externalMessageId,
        status: "replied",
        sender_type: "system",
      });
    } else {
      reportMessageSendFailed(ctx, { code: "API_ERROR", message: sent.message });
    }
  } catch (err) {
    logger.error("Escalation after agent failure failed", { ...ctx, error: String(err) });
    captureServerException(err, { ...ctx, stage: "escalation" });
  }
}

async function recordReply(
  db: SupabaseClient,
  r: {
    orgId: string;
    conversationId: string;
    messageId: string;
    correlationId: string;
    reply: string;
    externalMessageId: string;
    aiMetadata: Record<string, unknown> & { inputTokens: number; outputTokens: number };
  },
): Promise<void> {
  const ctx = { correlationId: r.correlationId, orgId: r.orgId, conversationId: r.conversationId };
  const { inputTokens, outputTokens } = r.aiMetadata;

  await db.from("messages").insert({
    organization_id: r.orgId,
    conversation_id: r.conversationId,
    direction: "outbound",
    content: r.reply,
    external_message_id: r.externalMessageId,
    status: "replied",
    sender_type: "ai",
    ai_metadata: r.aiMetadata,
    correlation_id: r.correlationId,
  });

  await db.from("messages").update({ status: "replied" }).eq("id", r.messageId);

  await db
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", r.conversationId);

  await incrementUsage(db, r.orgId, {
    messagesOut: 1,
    aiInputTokens: inputTokens,
    aiOutputTokens: outputTokens,
  });

  logger.info("Message processed successfully", { ...ctx, tokens: inputTokens + outputTokens });
  captureServerEvent("message_processed", {
    ...ctx,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
  });
}
