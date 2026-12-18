import { getAccountOverview, howTo } from "./account";
import { getCatalogItem, listCatalog, listCoupons } from "./catalog";
import { getConversation, getLeadSkill, listAppointments, listConversations, listLeadsSkill, listSales } from "./operations";
import type { AssistantSkill } from "./skill";

export { buildAssistantTools, runSkill, SkillError, type AssistantContext, type AssistantSkill } from "./skill";

/**
 * Every skill of the panel assistant. Adding one: write it with defineSkill (policy, zod input, execute) and list it
 * here. Every channel (dashboard, WhatsApp, Telegram) and the authorization check pick it up from this list.
 */
export const ASSISTANT_SKILLS: readonly AssistantSkill[] = [
  getAccountOverview,
  howTo,
  listCatalog,
  getCatalogItem,
  listCoupons,
  listSales,
  listLeadsSkill,
  getLeadSkill,
  listConversations,
  getConversation,
  listAppointments,
] as AssistantSkill[];
