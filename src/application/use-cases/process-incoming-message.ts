import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentRunner, ChannelKind, MessagingChannel, ToolRegistry } from "@/domain/ports";
import {
  buildSendTarget,
  getChannelConnection,
  type ChannelConnection,
} from "@/application/services/channel-connections";
import type { SecretStore } from "@/domain/ports";
import type { MessageId, ConversationId } from "@/domain/value-objects";
import { toOrgId, toCorrelationId } from "@/domain/value-objects";
import { acquireConversationLock, releaseConversationLock } from "../services/conversation-lock";
import { getMonthlyUsage } from "../services/monthly-usage";
import { notifyQuotaExceeded } from "../services/quota-notification";
import { incrementUsage } from "../services/usage-tracker";
import { needsBillingSetup } from "@/lib/billing-setup";
import { isBotQueueStatus } from "@/lib/conversation-status";
import {
  QUOTA_HANDOFF_MESSAGE,
  resolveEnabledToolsForOrg,
  CHATWOOT_LABEL_TOOL,
  CHATWOOT_HANDOFF_TOOL,
} from "@/lib/plans";
import { fetchAccountLabelTitles } from "@/application/services/conversation-labels";
import { fetchAccountAgents } from "@/application/services/conversation-assignment";
import { ChatwootClient } from "@/infrastructure/adapters/chatwoot/client";
import { handoffConversationToHuman } from "@/application/services/conversation-handoff";
import { regenerateAndStoreBotToken } from "@/application/services/chatwoot-agent-bot-provision";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import {
  reportAgentRunFailed,
  reportMessageSendFailed,
  reportPipelineAbort,
} from "@/lib/operational-telemetry";

const BILLING_ACTIVE_STATUSES = new Set(["active", "trialing"]);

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
  resolveChannel: (kind: ChannelKind) => MessagingChannel;
  toolRegistry: ToolRegistry;
  secretStore: SecretStore;
}

/** Sends through a native connection (WhatsApp Cloud / Telegram) to the conversation's contact. */
async function sendViaConnection(
  resolveChannel: Deps["resolveChannel"],
  secretStore: SecretStore,
  connection: ChannelConnection,
  externalContactId: string,
  content: string,
) {
  return resolveChannel(connection.channel).send({
    target: buildSendTarget(connection, secretStore, externalContactId),
    content,
  });
}

interface Input {
  orgId: string;
  conversationId: string;
  messageId: string;
  correlationId: string;
  /** Last Inngest attempt: escalate to a human instead of throwing for another retry. */
  isFinalAttempt?: boolean;
}

/** Thrown so Inngest retries the job (transient failure before the final attempt). */
export class RetryableProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableProcessingError";
  }
}

const HISTORY_LIMIT = 100;

export async function processIncomingMessage(deps: Deps, input: Input): Promise<void> {
  const { db, agentRunner, resolveChannel, toolRegistry, secretStore } = deps;
  const chatwootChannel = resolveChannel("chatwoot");
  const { orgId, conversationId, messageId, correlationId } = input;
  const ctx = { correlationId, orgId, conversationId };

  const locked = await acquireConversationLock(db, conversationId, correlationId);
  if (!locked) {
    // Inngest already serializes per conversation; a held lock is usually stale (crashed run).
    // Retry instead of dropping the customer's message; on the last attempt, proceed anyway.
    if (!input.isFinalAttempt) {
      throw new RetryableProcessingError("Conversation locked by another run");
    }
    logger.warn("Conversation lock still held on final attempt, proceeding", ctx);
  }

  try {
    const { data: org } = await db
      .from("organizations")
      .select("*")
      .eq("id", orgId)
      .single();

    if (!org) {
      logger.warn("Org not found", ctx);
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

    // Native conversations carry their connection; everything else goes through Chatwoot.
    const connection: ChannelConnection | null = conversation.channel_connection_id
      ? await getChannelConnection(db, conversation.channel_connection_id)
      : null;

    if (conversation.channel_connection_id) {
      if (!connection || connection.status !== "active" || !conversation.external_contact_id) {
        reportPipelineAbort("channel_connection_inactive", ctx);
        return;
      }
    } else if (org.chatwoot_status !== "active") {
      logger.warn("Chatwoot disconnected", ctx);
      return;
    }

    if (!isBotQueueStatus(conversation.status)) {
      logger.info("Conversation not in bot queue, skipping", {
        ...ctx,
        status: conversation.status,
      });
      return;
    }

    const subscriptionStatus = org.subscription_status ?? "trialing";
    if (!BILLING_ACTIVE_STATUSES.has(subscriptionStatus)) {
      reportPipelineAbort("subscription_inactive", { ...ctx, subscriptionStatus });
      return;
    }

    const messageQuota = org.message_quota ?? 500;
    const monthlyUsage = await getMonthlyUsage(db, orgId);

    if (monthlyUsage.messagesOut >= messageQuota && connection) {
      await db.from("conversations").update({ status: "open" }).eq("id", conversationId);
      const quotaSend = await sendViaConnection(
        resolveChannel,
        secretStore,
        connection,
        conversation.external_contact_id,
        QUOTA_HANDOFF_MESSAGE,
      );
      if (!quotaSend.ok) reportMessageSendFailed(ctx, quotaSend.error);
      await notifyQuotaExceeded(db, orgId, org.owner_user_id, {
        messagesOut: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      captureServerEvent("quota_exceeded_handoff", {
        ...ctx,
        messages_out: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      return;
    }

    if (monthlyUsage.messagesOut >= messageQuota) {
      let handoffToken: string | undefined;
      try {
        handoffToken = secretStore.decrypt(org.chatwoot_api_token);
      } catch {
        logger.error("Quota handoff: cannot decrypt Chatwoot token", ctx);
      }

      if (handoffToken && org.chatwoot_account_id && conversation.chatwoot_conversation_id) {
        let botHandoffToken: string | null = null;
        if (org.chatwoot_agent_bot_access_token) {
          try {
            botHandoffToken = secretStore.decrypt(org.chatwoot_agent_bot_access_token);
          } catch {
            /* use admin toggle only */
          }
        }
        await handoffConversationToHuman({
          db,
          orgId,
          conversationId,
          chatwoot: {
            apiUrl: org.chatwoot_api_url,
            adminToken: handoffToken,
            botToken: botHandoffToken,
            accountId: org.chatwoot_account_id,
            conversationId: conversation.chatwoot_conversation_id,
          },
          logContext: { ...ctx, trigger: "quota" },
        });

        await chatwootChannel.send({
          target: {
            kind: "chatwoot",
            apiUrl: org.chatwoot_api_url,
            apiToken: handoffToken,
            accountId: org.chatwoot_account_id,
            conversationId: conversation.chatwoot_conversation_id,
          },
          content: QUOTA_HANDOFF_MESSAGE,
        });
      } else {
        await db.from("conversations").update({ status: "open" }).eq("id", conversationId);
      }

      await notifyQuotaExceeded(db, orgId, org.owner_user_id, {
        messagesOut: monthlyUsage.messagesOut,
        quota: messageQuota,
      });

      logger.warn("Quota exceeded, switching to open (human)", {
        ...ctx,
        messagesOut: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      captureServerEvent("quota_exceeded_handoff", {
        ...ctx,
        messages_out: monthlyUsage.messagesOut,
        quota: messageQuota,
      });
      return;
    }

    // Most recent messages (newest first from the DB, then back to chronological order).
    // Ordering ascending with a limit would return the OLDEST messages and drop the current one
    // in long-lived conversations.
    const { data: recentMessages } = await db
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_LIMIT);
    const messages = [...(recentMessages ?? [])].reverse();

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

    // Messages sent in quick succession: an earlier job already replied after this one arrived.
    if (history.at(-1)?.direction === "outbound") {
      logger.info("Already answered by a newer reply, skipping", ctx);
      await db.from("messages").update({ status: "replied" }).eq("id", messageId);
      return;
    }

    const enabledToolNames = resolveEnabledToolsForOrg({
      ...org,
      hasKbDocuments: await orgHasReadyKbDocuments(db, orgId),
    });
    const registeredTools = toolRegistry.getToolsForOrg(toOrgId(orgId), enabledToolNames);

    let availableLabels: string[] | undefined;
    let availableAgents: { name: string; email?: string }[] | undefined;
    if (
      !connection &&
      org.chatwoot_status === "active" &&
      org.chatwoot_api_token &&
      org.chatwoot_api_url &&
      org.chatwoot_account_id
    ) {
      let chatwootAdminToken: string | undefined;
      try {
        chatwootAdminToken = secretStore.decrypt(org.chatwoot_api_token);
      } catch {
        logger.warn("Failed to decrypt Chatwoot token for account metadata", ctx);
      }

      if (chatwootAdminToken) {
        if (enabledToolNames.includes(CHATWOOT_LABEL_TOOL)) {
          try {
            availableLabels = await fetchAccountLabelTitles({
              apiUrl: org.chatwoot_api_url,
              apiToken: chatwootAdminToken,
              accountId: org.chatwoot_account_id,
            });
          } catch {
            logger.warn("Failed to fetch Chatwoot account labels", ctx);
          }
        }

        if (enabledToolNames.includes(CHATWOOT_HANDOFF_TOOL)) {
          try {
            availableAgents = await fetchAccountAgents({
              apiUrl: org.chatwoot_api_url,
              apiToken: chatwootAdminToken,
              accountId: org.chatwoot_account_id,
            });
          } catch {
            logger.warn("Failed to fetch Chatwoot account agents", ctx);
          }
        }
      }
    }

    let calendarCtx: import("@/domain/ports").CalendarContext | undefined;
    if (org.cal_managed_user_id && org.cal_access_token_enc && org.cal_event_type_id) {
      try {
        calendarCtx = {
          eventTypeId: org.cal_event_type_id,
          apiToken: secretStore.decrypt(org.cal_access_token_enc),
          timezone: org.cal_timezone ?? "America/Sao_Paulo",
          bookingUrl: null,
        };
      } catch {
        // A bad credential must not take the whole conversation down: answer without scheduling.
        logger.error("Cannot decrypt Cal.com token; running without calendar tools", ctx);
      }
    }

    const calendarToolNames = new Set(["check_calendar_availability", "book_calendar_appointment"]);
    const tools = calendarCtx
      ? registeredTools
      : registeredTools.filter((t) => !calendarToolNames.has(t.name));

    let paymentCtx: import("@/domain/ports").PaymentContext | undefined;
    if (org.stripe_account_status === "active" && org.stripe_account_id) {
      paymentCtx = { stripeAccountId: org.stripe_account_id };
    }

    let chatwootCtx: import("@/domain/ports").ChatwootContext | undefined;
    if (!connection && org.chatwoot_status === "active" && org.chatwoot_api_token && org.chatwoot_account_id) {
      let botAccessToken: string | null = null;
      if (org.chatwoot_agent_bot_access_token) {
        try {
          botAccessToken = secretStore.decrypt(org.chatwoot_agent_bot_access_token);
        } catch {
          logger.warn("Cannot decrypt bot token for handoff tool", ctx);
        }
      }

      const contactMetadata = conversation.contacts?.metadata;
      const rawCwContactId =
        contactMetadata &&
        typeof contactMetadata === "object" &&
        contactMetadata !== null &&
        "chatwoot_contact_id" in contactMetadata
          ? (contactMetadata as Record<string, unknown>).chatwoot_contact_id
          : undefined;
      const chatwootContactId =
        typeof rawCwContactId === "number"
          ? rawCwContactId
          : typeof rawCwContactId === "string" && rawCwContactId.trim()
            ? Number(rawCwContactId)
            : undefined;

      chatwootCtx = {
        apiUrl: org.chatwoot_api_url,
        apiToken: secretStore.decrypt(org.chatwoot_api_token),
        botAccessToken,
        accountId: org.chatwoot_account_id,
        conversationId: conversation.chatwoot_conversation_id,
        ...(chatwootContactId != null && !Number.isNaN(chatwootContactId)
          ? { contactId: chatwootContactId }
          : {}),
      };
      logger.info("Chatwoot context initialized", { accountId: org.chatwoot_account_id, conversationId: conversation.chatwoot_conversation_id });
    } else if (!connection) {
      logger.warn("Chatwoot context not available", { chatwoot_status: org.chatwoot_status, has_api_token: !!org.chatwoot_api_token, has_account_id: !!org.chatwoot_account_id });
    }

    const toolContext = {
      orgId: toOrgId(orgId),
      contactPhone: conversation.contacts?.phone ?? "",
      conversationId,
      localContactId: conversation.contacts?.id as string | undefined,
      calendar: calendarCtx,
      payment: paymentCtx,
      chatwoot: chatwootCtx,
    };

    logger.info("Running agent", {
      ...ctx,
      toolCount: tools.length,
      toolNames: tools.map((t) => t.name),
      calendarEnabled: !!calendarCtx,
      historyLength: history.length,
    });

    const agentResult = await agentRunner.run({
      systemPrompt: org.system_prompt,
      knowledgeBase: org.knowledge_base,
      history,
      tools,
      toolContext,
      orgId: toOrgId(orgId),
      model: org.model,
      language: org.language,
      availableLabels,
      availableAgents,
    });

    if (!agentResult.ok) {
      reportAgentRunFailed(ctx, agentResult.error, org.model);
      if (!input.isFinalAttempt) {
        // Transient (rate limit, timeout, provider error): let Inngest retry with backoff.
        throw new RetryableProcessingError(`Agent run failed: ${agentResult.error.code}`);
      }
      await db
        .from("messages")
        .update({ status: "failed" })
        .eq("id", messageId);
      // Never leave the customer in silence: hand off to a human with an internal note.
      await escalateAfterAgentFailure(
        { db, secretStore, resolveChannel, chatwootChannel },
        { org, conversation, connection, ctx, reason: `${agentResult.error.code}: ${agentResult.error.message}` },
      );
      return;
    }

    const { reply, inputTokens, outputTokens } = agentResult.value;

    if (!reply || reply.trim().length === 0) {
      reportPipelineAbort("empty_reply", ctx);
      return;
    }

    if (connection) {
      const nativeResult = await sendViaConnection(
        resolveChannel,
        secretStore,
        connection,
        conversation.external_contact_id,
        reply,
      );
      if (!nativeResult.ok) {
        reportMessageSendFailed(ctx, nativeResult.error);
        await db.from("messages").update({ status: "failed" }).eq("id", messageId);
        return;
      }
      await recordReply(db, {
        orgId,
        conversationId,
        messageId,
        correlationId,
        reply,
        externalMessageId: `${connection.channel === "telegram" ? "tg" : "wa"}-out:${nativeResult.value}`,
        aiMetadata: {
          inputTokens,
          outputTokens,
          cacheReadTokens: agentResult.value.cacheReadTokens,
          cacheCreationTokens: agentResult.value.cacheCreationTokens,
          channel: connection.channel,
        },
      });
      return;
    }

    const agentBotConfigured = !!org.chatwoot_agent_bot_id;
    let sendToken: string | null = null;
    if (org.chatwoot_agent_bot_access_token) {
      try {
        sendToken = secretStore.decrypt(org.chatwoot_agent_bot_access_token);
      } catch {
        logger.warn("Cannot decrypt agent bot token", ctx);
      }
    }

    if (agentBotConfigured && !sendToken) {
      reportPipelineAbort("agent_bot_token_missing", ctx, "error");
      await db.from("messages").update({ status: "failed" }).eq("id", messageId);
      return;
    }

    const usedBotToken = !!sendToken;
    if (!sendToken && org.chatwoot_api_token) {
      try {
        sendToken = secretStore.decrypt(org.chatwoot_api_token);
      } catch {
        reportPipelineAbort("chatwoot_token_decrypt_failed", ctx, "error");
        await db
          .from("messages")
          .update({ status: "failed" })
          .eq("id", messageId);
        return;
      }
    }
    if (!sendToken) {
      reportPipelineAbort("no_chatwoot_send_token", ctx, "error");
      await db.from("messages").update({ status: "failed" }).eq("id", messageId);
      return;
    }

    const { data: statusRow } = await db
      .from("conversations")
      .select("status")
      .eq("id", conversationId)
      .single();

    if (
      usedBotToken &&
      isBotQueueStatus(statusRow?.status ?? conversation.status) &&
      org.chatwoot_api_url &&
      org.chatwoot_api_token
    ) {
      try {
        const adminToken = secretStore.decrypt(org.chatwoot_api_token);
        const cw = new ChatwootClient(org.chatwoot_api_url, adminToken);
        await cw.toggleConversationStatus(
          org.chatwoot_account_id,
          conversation.chatwoot_conversation_id,
          "pending",
        );
      } catch (err) {
        logger.warn("Could not set Chatwoot conversation to pending before bot reply", {
          ...ctx,
          error: String(err),
        });
      }
    }

    const agentBotId =
      usedBotToken && org.chatwoot_agent_bot_id
        ? Number(org.chatwoot_agent_bot_id)
        : undefined;

    logger.info("Sending Chatwoot reply", { ...ctx, usedBotToken, agentBotConfigured, agentBotId });

    const target = {
      kind: "chatwoot" as const,
      apiUrl: org.chatwoot_api_url,
      apiToken: sendToken,
      accountId: org.chatwoot_account_id,
      conversationId: conversation.chatwoot_conversation_id,
      agentBotId,
    };

    let sendResult = await chatwootChannel.send({ target, content: reply });

    if (
      !sendResult.ok &&
      sendResult.error.code === "UNAUTHORIZED" &&
      usedBotToken &&
      org.chatwoot_agent_bot_id &&
      org.chatwoot_api_token
    ) {
      const freshToken = await regenerateAndStoreBotToken(db, secretStore, orgId, {
        chatwoot_api_url: org.chatwoot_api_url,
        chatwoot_api_token: org.chatwoot_api_token,
        chatwoot_account_id: org.chatwoot_account_id,
        chatwoot_agent_bot_id: org.chatwoot_agent_bot_id,
      }, ctx);
      if (freshToken) {
        sendResult = await chatwootChannel.send({
          target: { ...target, apiToken: freshToken },
          content: reply,
        });
      }
    }

    if (!sendResult.ok) {
      reportMessageSendFailed(ctx, sendResult.error);
      await db
        .from("messages")
        .update({ status: "failed" })
        .eq("id", messageId);
      return;
    }

    await recordReply(db, {
      orgId,
      conversationId,
      messageId,
      correlationId,
      reply,
      externalMessageId: `cw:${sendResult.value}`,
      aiMetadata: {
        inputTokens,
        outputTokens,
        cacheReadTokens: agentResult.value.cacheReadTokens,
        cacheCreationTokens: agentResult.value.cacheCreationTokens,
        sentAsBot: usedBotToken,
      },
    });
  } finally {
    await releaseConversationLock(db, conversationId);
  }
}

export const AGENT_FAILURE_CUSTOMER_MESSAGE =
  "Recebemos sua mensagem! Um de nossos atendentes vai continuar o atendimento em instantes. 🙂";

/** Final-attempt fallback when the AI could not produce a reply: move to the human queue and tell everyone. */
async function escalateAfterAgentFailure(
  deps: {
    db: SupabaseClient;
    secretStore: SecretStore;
    resolveChannel: Deps["resolveChannel"];
    chatwootChannel: MessagingChannel;
  },
  p: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    org: Record<string, any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    conversation: Record<string, any>;
    connection: ChannelConnection | null;
    ctx: Record<string, string>;
    reason: string;
  },
): Promise<void> {
  const { db, secretStore, resolveChannel, chatwootChannel } = deps;
  const { org, conversation, connection, ctx } = p;
  const logContext = { ...ctx, trigger: "agent_failure" };

  try {
    if (connection) {
      await handoffConversationToHuman({ db, orgId: ctx.orgId!, conversationId: ctx.conversationId!, logContext });
      const sent = await sendViaConnection(
        resolveChannel,
        secretStore,
        connection,
        conversation.external_contact_id,
        AGENT_FAILURE_CUSTOMER_MESSAGE,
      );
      if (!sent.ok) reportMessageSendFailed(ctx, sent.error);
      return;
    }

    if (!org.chatwoot_api_token || !org.chatwoot_account_id || !conversation.chatwoot_conversation_id) {
      await handoffConversationToHuman({ db, orgId: ctx.orgId!, conversationId: ctx.conversationId!, logContext });
      return;
    }

    const adminToken = secretStore.decrypt(org.chatwoot_api_token);
    let botToken: string | null = null;
    if (org.chatwoot_agent_bot_access_token) {
      try {
        botToken = secretStore.decrypt(org.chatwoot_agent_bot_access_token);
      } catch {
        /* admin token is enough */
      }
    }

    const cw = new ChatwootClient(org.chatwoot_api_url, adminToken);
    await cw.sendPrivateNote(
      org.chatwoot_account_id,
      conversation.chatwoot_conversation_id,
      `🤖 A IA não conseguiu responder esta mensagem (${p.reason.slice(0, 200)}). Conversa enviada para atendimento humano.`,
    );

    await chatwootChannel.send({
      target: {
        kind: "chatwoot",
        apiUrl: org.chatwoot_api_url,
        apiToken: botToken ?? adminToken,
        accountId: org.chatwoot_account_id,
        conversationId: conversation.chatwoot_conversation_id,
      },
      content: AGENT_FAILURE_CUSTOMER_MESSAGE,
    });

    await handoffConversationToHuman({
      db,
      orgId: ctx.orgId!,
      conversationId: ctx.conversationId!,
      chatwoot: {
        apiUrl: org.chatwoot_api_url,
        adminToken,
        botToken,
        accountId: org.chatwoot_account_id,
        conversationId: conversation.chatwoot_conversation_id,
      },
      logContext,
    });
  } catch (err) {
    logger.error("Escalation after agent failure failed", { ...ctx, error: String(err) });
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
