import { z } from "zod/v4";
import { listLeadStages, moveLeadToStage } from "@/application/services/lead-stages";
import { loadConversationForReply, replyToConversation } from "@/application/services/inbox-reply";
import { sendEmailToPerson } from "@/application/services/person-email";
import { memberRoleOf } from "@/lib/permissions";
import { defineSkill, expectOk, SkillError, type AssistantContext } from "./skill";

/** Writes that reach one customer or one lead. Never in bulk: one confirmation, one person. */

const preview = (s: string, max = 300) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

async function contactName(ctx: AssistantContext, contactId: string): Promise<string | null> {
  const { data } = await ctx.db.from("contacts").select("name, phone, email").eq("id", contactId).eq("organization_id", ctx.actor.orgId).maybeSingle();
  if (!data) return null;
  return (data.name as string | null) || (data.email as string | null) || (data.phone as string | null) || "Lead sem nome";
}

export const moveLead = defineSkill({
  name: "move_lead",
  description: "Moves a lead to another stage of the funnel (Kanban). Lead id from list_leads; stage by its exact name (get_lead shows the current one).",
  kind: "write",
  permission: "leads.write",
  features: ["leads"],
  input: z.object({ contactId: z.uuid(), stageName: z.string().min(1).max(60) }),
  async execute(ctx, { contactId, stageName }) {
    if (!(await contactName(ctx, contactId))) throw new SkillError("Lead não encontrado.");
    const stages = await listLeadStages(ctx.db, ctx.actor.orgId);
    const stage = stages.find((s) => s.name.trim().toLowerCase() === stageName.trim().toLowerCase());
    if (!stage) throw new SkillError(`Não existe a etapa "${stageName}". Etapas: ${stages.map((s) => s.name).join(", ")}.`);
    const r = await moveLeadToStage(ctx.db, ctx.actor.orgId, contactId, stage.id);
    if (!r.ok) throw new SkillError(r.error);
    return { ok: true, stage: stage.name };
  },
  async confirmation(ctx, { contactId, stageName }) {
    return { title: `Mover ${(await contactName(ctx, contactId)) ?? "(lead não encontrado)"} no funil`, details: [`Nova etapa: ${stageName}`] };
  },
});

export const replyToConversationSkill = defineSkill({
  name: "reply_to_conversation",
  description:
    "Sends a message to the customer in one Inbox conversation, as this person (it takes the conversation from the AI), or adds an internal note the customer never sees. Write the exact text the person approved; conversation id from list_conversations.",
  kind: "write",
  permission: "inbox.reply",
  features: ["inbox"],
  input: z.object({
    conversationId: z.uuid(),
    content: z.string().min(1).max(4000),
    internalNote: z.boolean().default(false),
  }),
  async execute(ctx, { conversationId, content, internalNote }) {
    const actor = { orgId: ctx.actor.orgId, userId: ctx.actor.userId, role: memberRoleOf(ctx.actor.orgRole) };
    const loaded = await expectOk(await loadConversationForReply(ctx.db, actor, conversationId), "inboxErrors");
    await expectOk(await replyToConversation(ctx.db, actor, loaded.conv, { content, internalNote }), "inboxErrors");
    return { ok: true, sent: !internalNote, link: `/${ctx.actor.orgSlug}/inbox?c=${conversationId}` };
  },
  async confirmation(ctx, { conversationId, content, internalNote }) {
    const { data } = await ctx.db
      .from("conversations")
      .select("channel, contacts(name, phone)")
      .eq("id", conversationId)
      .eq("organization_id", ctx.actor.orgId)
      .maybeSingle();
    const contact = (data?.contacts ?? null) as { name?: string | null; phone?: string | null } | null;
    const who = contact?.name || contact?.phone || "(conversa não encontrada)";
    return internalNote
      ? { title: `Adicionar uma nota interna na conversa com ${who}`, details: [`Nota: "${preview(content)}"`, "O cliente não vê a nota."] }
      : {
          title: `Enviar mensagem para ${who}${data?.channel ? ` (${data.channel})` : ""}`,
          details: [`Mensagem: "${preview(content)}"`, "Ela sai em seu nome e a conversa passa para você."],
        };
  },
});

export const sendEmailSkill = defineSkill({
  name: "send_email",
  description:
    "E-mails ONE person of the company's audience (a customer or a subscriber), with the store's e-mail layout and unsubscribe link. Never for lists: for many people use Broadcasts in the panel. Write the exact subject and text the person approved.",
  kind: "write",
  permission: "org.manage",
  features: ["broadcasts"],
  input: z.object({
    to: z.email(),
    subject: z.string().min(1).max(150),
    text: z.string().min(1).max(5000).describe("Plain text; blank lines separate paragraphs"),
  }),
  async execute(ctx, input) {
    const r = await expectOk(await sendEmailToPerson(ctx.db, ctx.actor.orgId, input), "assistantErrors");
    return { ok: true, sentTo: r.to };
  },
  confirmation(_ctx, { to, subject, text }) {
    return { title: `Enviar um e-mail para ${to}`, details: [`Assunto: "${subject}"`, `Texto: "${preview(text)}"`] };
  },
});
