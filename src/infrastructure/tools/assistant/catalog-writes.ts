import { z } from "zod/v4";
import { updateCatalogItem } from "@/application/services/catalog-items";
import { saveServiceFor } from "@/application/services/service-offerings";
import { createStoreDiscount, setStoreDiscountActive, type DiscountOrg } from "@/application/services/store-discounts";
import { defineSkill, expectOk, SkillError, type AssistantContext } from "./skill";

/** Writes on what the company sells. Each one runs the same service as the screen, after the person confirms. */

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const dateBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

async function discountOrg(ctx: AssistantContext): Promise<DiscountOrg> {
  const { data } = await ctx.db.from("organizations").select("id, slug, stripe_account_id").eq("id", ctx.actor.orgId).single();
  if (!data) throw new SkillError("Empresa não encontrada.");
  return data as DiscountOrg;
}

async function itemTitle(ctx: AssistantContext, kind: "product" | "course" | "digital_product" | "service", id: string): Promise<string | null> {
  const table = kind === "course" ? "courses" : kind === "service" ? "services" : "digital_products";
  const { data } = await ctx.db
    .from(table)
    .select(kind === "service" ? "name" : "title")
    .eq("id", id)
    .eq("organization_id", ctx.actor.orgId)
    .maybeSingle();
  const row = data as { title?: string; name?: string } | null;
  return row?.title ?? row?.name ?? null;
}

const couponInput = z.object({
  code: z.string().describe("Code customers type, 3-30 letters, digits, - or _ (saved in upper case)"),
  percentOff: z.number().int().min(1).max(100).optional().describe("Percent off. Give this or amountOffBrl, never both"),
  amountOffBrl: z.number().min(0.5).optional().describe("Fixed amount off in BRL"),
  maxUses: z.number().int().min(1).optional().describe("How many times it can be used in total"),
  expiresAt: z.string().optional().describe("ISO date-time after which it stops working"),
  description: z.string().max(200).optional(),
  appliesTo: z
    .object({ kind: z.enum(["product", "course"]), id: z.uuid() })
    .optional()
    .describe("Limit to one digital product or course (ids from list_catalog). Omit for every product"),
});

export const createCoupon = defineSkill({
  name: "create_coupon",
  description: "Creates a store coupon (on the company's Stripe). Use list_catalog first to get the id when it is for one item.",
  kind: "write",
  permission: "org.manage",
  features: ["creator_store"],
  input: couponInput,
  async execute(ctx, input) {
    const r = await expectOk(await createStoreDiscount(ctx.db, await discountOrg(ctx), input), "discountErrors");
    return { ok: true, code: r.code, link: `/${ctx.actor.orgSlug}/store/discounts` };
  },
  async confirmation(ctx, input) {
    const target = input.appliesTo ? await itemTitle(ctx, input.appliesTo.kind, input.appliesTo.id) : null;
    return {
      title: `Criar o cupom ${input.code.trim().toUpperCase()}`,
      details: [
        input.percentOff ? `Desconto de ${input.percentOff}%` : `Desconto de ${money(input.amountOffBrl ?? 0)}`,
        input.appliesTo ? `Vale só para: ${target ?? "(item não encontrado)"}` : "Vale para todos os produtos",
        input.maxUses ? `Limite de ${input.maxUses} usos` : "Sem limite de usos",
        input.expiresAt ? `Válido até ${dateBr(input.expiresAt)}` : "Sem data para acabar",
      ],
    };
  },
});

export const setCouponActive = defineSkill({
  name: "set_coupon_active",
  description: "Turns a store coupon on or off (id from list_coupons). Turning off is reversible; nothing is deleted.",
  kind: "write",
  permission: "org.manage",
  features: ["creator_store"],
  input: z.object({ couponId: z.uuid(), active: z.boolean() }),
  async execute(ctx, { couponId, active }) {
    await expectOk(await setStoreDiscountActive(ctx.db, await discountOrg(ctx), couponId, active), "discountErrors");
    return { ok: true, active };
  },
  async confirmation(ctx, { couponId, active }) {
    const { data } = await ctx.db.from("store_discounts").select("code").eq("id", couponId).eq("organization_id", ctx.actor.orgId).maybeSingle();
    const code = (data?.code as string | undefined) ?? "(cupom não encontrado)";
    return { title: `${active ? "Ativar" : "Desativar"} o cupom ${code}`, details: [active ? "Ele volta a valer no checkout." : "Ele deixa de valer no checkout. Dá para ativar de novo depois."] };
  },
});

export const updateCatalogItemSkill = defineSkill({
  name: "update_catalog_item",
  description:
    "Changes a digital product or course: title, description, price, one-time or recurring billing, or whether it is for sale (active). Get the id and current values with list_catalog / get_catalog_item first. Only send the fields that change.",
  kind: "write",
  permission: "org.manage",
  features: ["digital_products", "courses"],
  input: z.object({
    kind: z.enum(["digital_product", "course"]),
    id: z.uuid(),
    title: z.string().max(200).optional(),
    description: z.string().max(2000).optional(),
    priceBrl: z.number().min(0).max(999_999).optional(),
    paymentType: z.enum(["one_time", "recurring"]).optional(),
    active: z.boolean().optional(),
  }),
  async execute(ctx, { kind, id, ...patch }) {
    if (!ctx.actor.features.includes(kind === "course" ? "courses" : "digital_products")) {
      throw new SkillError("Seu plano não inclui este tipo de produto.");
    }
    await expectOk(await updateCatalogItem(ctx.db, ctx.actor.orgId, kind, id, patch), kind === "course" ? "courseErrors" : "productErrors");
    return { ok: true, link: kind === "course" ? `/${ctx.actor.orgSlug}/courses/${id}` : `/${ctx.actor.orgSlug}/products?tab=digital` };
  },
  async confirmation(ctx, input) {
    const name = (await itemTitle(ctx, input.kind, input.id)) ?? "(item não encontrado)";
    const details = [
      input.title !== undefined && `Título: "${input.title}"`,
      input.description !== undefined && `Descrição: "${input.description.slice(0, 140)}${input.description.length > 140 ? "…" : ""}"`,
      input.priceBrl !== undefined && `Preço: ${money(input.priceBrl)}`,
      input.paymentType !== undefined && `Cobrança: ${input.paymentType === "recurring" ? "recorrente" : "pagamento único"}`,
      input.active !== undefined && (input.active ? "Colocar à venda" : "Tirar de venda (fica salvo)"),
    ].filter((x): x is string => typeof x === "string");
    return { title: `Alterar ${input.kind === "course" ? "o curso" : "o produto"} "${name}"`, details };
  },
});

export const saveServiceSkill = defineSkill({
  name: "save_service",
  description:
    "Creates a service the AI sells and books in the chat (session, consultation), or updates one when id is given (ids from list_catalog with kind service). Send every field: for an update, keep the current values of what does not change.",
  kind: "write",
  permission: "org.manage",
  features: [],
  input: z.object({
    id: z.uuid().optional(),
    name: z.string().max(120),
    priceBrl: z.number().min(1).max(100_000),
    durationMinutes: z.number().int().min(5).max(720).nullable().describe("null when it has no fixed length"),
    capacity: z.number().int().min(1).max(100).nullable().describe("Customers per time slot; null for one at a time"),
    description: z.string().max(500).default(""),
  }),
  async execute(ctx, { priceBrl, ...v }) {
    const r = await expectOk(await saveServiceFor(ctx.db, ctx.actor.orgId, { ...v, priceCents: Math.round(priceBrl * 100) }), "serviceErrors");
    return { ok: true, id: r.id, ...(r.warning ? { warning: "Serviço salvo, mas o texto da IA passou do limite. Encurte as instruções do Agente de IA." } : {}) };
  },
  async confirmation(ctx, input) {
    const current = input.id ? await itemTitle(ctx, "service", input.id) : null;
    return {
      title: input.id ? `Alterar o serviço "${current ?? "(não encontrado)"}"` : `Criar o serviço "${input.name}"`,
      details: [
        `Nome: "${input.name}"`,
        `Preço: ${money(input.priceBrl)}`,
        input.durationMinutes ? `Duração: ${input.durationMinutes} min` : "Sem duração fixa",
        input.capacity && input.capacity > 1 ? `Até ${input.capacity} clientes por horário` : "Um cliente por horário",
        ...(input.description ? [`Detalhes: "${input.description.slice(0, 140)}"`] : []),
      ],
    };
  },
});
