import { getAccountOverview, howTo } from "./account";
import { getAgentInstructions, updateAgentInstructions } from "./agent-settings";
import { getCatalogItem, listCatalog, listCoupons } from "./catalog";
import { createCoupon, saveServiceSkill, setCouponActive, updateCatalogItemSkill } from "./catalog-writes";
import { moveLead, replyToConversationSkill, sendEmailSkill } from "./crm-writes";
import { getConversation, getLeadSkill, listAppointments, listConversations, listLeadsSkill, listSales } from "./operations";
import { editStorePage, getStorePage, publishStorePage } from "./site";
import type { AssistantSkill } from "./skill";

export {
  buildAssistantTools,
  describeAction,
  runSkill,
  SkillError,
  type ActionSummary,
  type AssistantContext,
  type AssistantSkill,
} from "./skill";

/**
 * Every skill of the panel assistant. Adding one: write it with defineSkill (policy, zod input, execute and, for a
 * write, the confirmation summary) and list it here. Every channel (dashboard, WhatsApp, Telegram) and the
 * authorization check pick it up from this list. Writes always wait for the person to confirm.
 */
export const ASSISTANT_SKILLS: readonly AssistantSkill[] = [
  // Reads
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
  getStorePage,
  getAgentInstructions,
  // Writes (confirmed by the person first)
  createCoupon,
  setCouponActive,
  updateCatalogItemSkill,
  saveServiceSkill,
  editStorePage,
  publishStorePage,
  updateAgentInstructions,
  moveLead,
  replyToConversationSkill,
  sendEmailSkill,
] as AssistantSkill[];
