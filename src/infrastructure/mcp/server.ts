import type { SupabaseClient } from "@supabase/supabase-js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import type { ApiKeyContext } from "@/application/services/api-keys";
import { getLeadDetail, listLeads } from "@/application/services/leads";
import { getConversationThread, listInboxConversations, type InboxTab } from "@/application/services/inbox";
import { sendToConversation } from "@/application/services/conversation-sender";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { createMessagingChannel } from "@/infrastructure/adapters/messaging-channel-factory";
import { LEAD_STATUSES } from "@/lib/leads";
import { logger } from "@/lib/logger";

const QUEUES = ["ai", "unassigned", "all", "resolved"] as const;

function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

const NO_WRITE = "Esta chave é só de leitura. Crie uma chave com permissão para responder em Integrações → Claude e ChatGPT.";

/**
 * MCP server for one company, built per request from its API key. Every query is filtered by `ctx.orgId`:
 * a key never sees another company's data. Writes need the "write" scope.
 */
export function buildInboxyMcpServer(db: SupabaseClient, ctx: ApiKeyContext): McpServer {
  const server = new McpServer({ name: "inboxy", version: "1.0.0" });
  const canWrite = ctx.scopes.includes("write");

  server.registerTool(
    "list_leads",
    {
      title: "Listar leads",
      description:
        "Lists the company's leads (customers who talked to the business), newest contact first, 50 per page. " +
        "Status: novo, interessado, aguardando_pagamento, cliente, perdido.",
      inputSchema: {
        status: z.enum(LEAD_STATUSES).optional(),
        search: z.string().max(80).optional().describe("Name, phone or e-mail"),
        page: z.number().int().min(0).max(200).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ status, search, page }) => {
      const { rows, total } = await listLeads(db, ctx.orgId, { status, q: search, page });
      return json({ total, page: page ?? 0, leads: rows });
    },
  );

  server.registerTool(
    "get_lead",
    {
      title: "Ver lead",
      description: "Details of one lead: summary, interests, orders and the id of their latest conversation.",
      inputSchema: { lead_id: z.string().uuid() },
      annotations: { readOnlyHint: true },
    },
    async ({ lead_id }) => {
      const lead = await getLeadDetail(db, ctx.orgId, lead_id);
      return lead ? json(lead) : fail("Lead não encontrado.");
    },
  );

  server.registerTool(
    "list_conversations",
    {
      title: "Listar conversas",
      description:
        "Lists conversations, newest first. queue: ai (being handled by the AI), unassigned (waiting for a human), " +
        "all, resolved.",
      inputSchema: {
        queue: z.enum(QUEUES).default("all"),
        search: z.string().max(80).optional().describe("Customer name or phone"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ queue, search }) => {
      const page = await listInboxConversations(db, {
        orgId: ctx.orgId,
        userId: ctx.userId ?? "",
        role: "admin",
        tab: queue as InboxTab,
        search,
      });
      return json({ conversations: page.items });
    },
  );

  server.registerTool(
    "get_conversation",
    {
      title: "Ler conversa",
      description: "Reads a conversation: customer, status and the latest messages (oldest first).",
      inputSchema: { conversation_id: z.string().uuid() },
      annotations: { readOnlyHint: true },
    },
    async ({ conversation_id }) => {
      const thread = await getConversationThread(db, ctx.orgId, conversation_id);
      if (!thread) return fail("Conversa não encontrada.");
      return json({
        id: thread.id,
        status: thread.status,
        channel: thread.channel,
        customer: { name: thread.contactName, phone: thread.contactPhone, email: thread.contactEmail },
        messages: thread.messages.map((m) => ({
          from: m.sender,
          internalNote: m.isInternalNote,
          at: m.createdAt,
          text: m.content,
        })),
      });
    },
  );

  server.registerTool(
    "add_internal_note",
    {
      title: "Adicionar nota interna",
      description: "Adds a note to the conversation that only the team sees. The customer does not receive it.",
      inputSchema: { conversation_id: z.string().uuid(), text: z.string().min(1).max(4000) },
    },
    async ({ conversation_id, text }) => {
      if (!canWrite) return fail(NO_WRITE);
      const conv = await loadConversation(db, ctx.orgId, conversation_id);
      if (!conv) return fail("Conversa não encontrada.");
      const { error } = await db.from("messages").insert({
        organization_id: ctx.orgId,
        conversation_id: conv.id,
        direction: "outbound",
        content: text,
        status: "replied",
        sender_type: "human",
        sender_user_id: ctx.userId,
        is_internal_note: true,
      });
      return error ? fail("Não foi possível salvar a nota.") : json({ ok: true });
    },
  );

  server.registerTool(
    "send_message",
    {
      title: "Enviar mensagem ao cliente",
      description:
        "Sends a message to the customer in the conversation's channel (WhatsApp, Instagram, Messenger, e-mail, Telegram or website chat), as the " +
        "team. The conversation leaves the AI and goes to a human. Confirm the text with the user before sending. " +
        "WhatsApp only accepts free text within 24h of the customer's last message.",
      inputSchema: { conversation_id: z.string().uuid(), text: z.string().min(1).max(4000) },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    async ({ conversation_id, text }) => {
      if (!canWrite) return fail(NO_WRITE);
      const conv = await loadConversation(db, ctx.orgId, conversation_id);
      if (!conv) return fail("Conversa não encontrada.");
      if (conv.status === "closed") return fail("A conversa está resolvida. Reabra no Inbox antes de responder.");
      const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
      if (!encryptionKey) return fail("Servidor sem ENCRYPTION_KEY configurada.");

      const sent = await sendToConversation(
        { db, secretStore: new AesSecretStore(encryptionKey), resolveChannel: createMessagingChannel },
        conv,
        text,
        { enforceWhatsAppWindow: true },
      );
      if (!sent.ok) {
        logger.warn("MCP send_message failed", { orgId: ctx.orgId, conversationId: conv.id, code: sent.code });
        return fail(sent.message);
      }
      const now = new Date().toISOString();
      await db.from("messages").insert({
        organization_id: ctx.orgId,
        conversation_id: conv.id,
        direction: "outbound",
        content: text,
        external_message_id: sent.externalMessageId,
        status: "replied",
        sender_type: "human",
        sender_user_id: ctx.userId,
      });
      await db
        .from("conversations")
        .update({ status: "open", assigned_to: conv.assigned_to ?? ctx.userId, last_message_at: now, updated_at: now })
        .eq("id", conv.id);
      if (conv.status === "pending") await cancelPendingFollowups(db, conv.id, "human_reply");
      return json({ ok: true });
    },
  );

  return server;
}

async function loadConversation(db: SupabaseClient, orgId: string, id: string) {
  const { data } = await db
    .from("conversations")
    .select("id, organization_id, status, assigned_to, channel, channel_connection_id, external_contact_id, last_inbound_at")
    .eq("id", id)
    .eq("organization_id", orgId)
    .maybeSingle();
  return data as
    | {
        id: string;
        organization_id: string;
        status: string;
        assigned_to: string | null;
        channel: string | null;
        channel_connection_id: string | null;
        external_contact_id: string | null;
        last_inbound_at: string | null;
      }
    | null;
}
