import { z } from "zod/v4";
import { StripeCatalogAdapter } from "@/infrastructure/adapters/stripe/catalog-adapter";
import { defineSkill, SkillError, type AssistantContext } from "./skill";

/** Everything the company sells, as registered. Prices always come from here, never from memory. */

const KINDS = ["digital_product", "course", "service", "stripe"] as const;
type Kind = (typeof KINDS)[number];

const brl = (cents: number) => Math.round(cents) / 100;

interface CatalogItem {
  id: string;
  kind: Kind;
  title: string;
  priceBrl: number | null;
  paymentType?: string | null;
  billingCycle?: string | null;
  active: boolean;
  description?: string | null;
}

async function ownItems(ctx: AssistantContext, kinds: Set<Kind>, search?: string): Promise<CatalogItem[]> {
  const { db, actor } = ctx;
  const like = search ? `%${search.replace(/[%_,()]/g, " ").trim()}%` : null;
  const [products, courses, services] = await Promise.all([
    kinds.has("digital_product")
      ? (like
          ? db.from("digital_products").select("id, title, price_brl, payment_type, billing_cycle, active").eq("organization_id", actor.orgId).is("archived_at", null).ilike("title", like)
          : db.from("digital_products").select("id, title, price_brl, payment_type, billing_cycle, active").eq("organization_id", actor.orgId).is("archived_at", null)
        ).limit(100)
      : null,
    kinds.has("course")
      ? (like
          ? db.from("courses").select("id, title, price_brl, payment_type, active").eq("organization_id", actor.orgId).is("archived_at", null).ilike("title", like)
          : db.from("courses").select("id, title, price_brl, payment_type, active").eq("organization_id", actor.orgId).is("archived_at", null)
        ).limit(100)
      : null,
    kinds.has("service")
      ? (like
          ? db.from("services").select("id, name, price_cents, duration_minutes, active").eq("organization_id", actor.orgId).ilike("name", like)
          : db.from("services").select("id, name, price_cents, duration_minutes, active").eq("organization_id", actor.orgId)
        ).limit(100)
      : null,
  ]);
  const items: CatalogItem[] = [];
  for (const r of products?.data ?? []) {
    items.push({ id: r.id, kind: "digital_product", title: r.title, priceBrl: Number(r.price_brl ?? 0), paymentType: r.payment_type, billingCycle: r.billing_cycle, active: !!r.active });
  }
  for (const r of courses?.data ?? []) {
    items.push({ id: r.id, kind: "course", title: r.title, priceBrl: Number(r.price_brl ?? 0), paymentType: r.payment_type, active: !!r.active });
  }
  for (const r of services?.data ?? []) {
    items.push({ id: r.id, kind: "service", title: r.name, priceBrl: r.price_cents == null ? null : brl(r.price_cents), active: !!r.active, description: r.duration_minutes ? `${r.duration_minutes} min` : null });
  }
  return items;
}

async function stripeItems(ctx: AssistantContext, search?: string): Promise<{ items: CatalogItem[]; error?: string }> {
  const res = await new StripeCatalogAdapter(ctx.db).listProducts(ctx.actor.orgId, { query: search, limit: 50 });
  if (!res.ok) return { items: [], error: res.error.code === "AUTH_FAILED" ? "Stripe não conectado." : "Não consegui ler o catálogo do Stripe agora." };
  return {
    items: res.value.map((p) => ({
      id: p.id,
      kind: "stripe" as const,
      title: p.name,
      priceBrl: p.defaultPrice ? brl(p.defaultPrice.unitAmount) : null,
      paymentType: p.defaultPrice?.recurring ? "recurring" : "one_time",
      billingCycle: p.defaultPrice?.recurring ? `${p.defaultPrice.recurring.intervalCount} ${p.defaultPrice.recurring.interval}` : null,
      active: p.active,
    })),
  };
}

export const listCatalog = defineSkill({
  name: "list_catalog",
  description:
    "Lists what the company sells, exactly as registered: digital products, courses and mentorships (kind=course), " +
    "services (scheduling) and products registered directly in the connected Stripe account. Includes price in BRL " +
    "and whether each item is active. Always call this (or get_catalog_item) before stating any price or product detail.",
  kind: "read",
  permission: "org.manage",
  features: [],
  input: z.object({
    kinds: z.array(z.enum(KINDS)).optional().describe("Filter by kind; default all"),
    search: z.string().max(80).optional().describe("Part of the title"),
  }),
  async execute(ctx, { kinds, search }) {
    const wanted = new Set<Kind>(kinds?.length ? kinds : KINDS);
    const sellsOnStripe = ctx.actor.features.includes("store");
    const [own, stripe] = await Promise.all([
      ownItems(ctx, wanted, search),
      wanted.has("stripe") && sellsOnStripe ? stripeItems(ctx, search) : Promise.resolve({ items: [] as CatalogItem[] }),
    ]);
    return {
      items: [...own, ...stripe.items],
      ...("error" in stripe && stripe.error ? { stripeNote: stripe.error } : {}),
    };
  },
});

export const getCatalogItem = defineSkill({
  name: "get_catalog_item",
  description:
    "Full details of one item from list_catalog: description, price, payment type, and for courses the modules and " +
    "lessons; for digital products and courses also the order bumps (checkout extras) and how many were sold.",
  kind: "read",
  permission: "org.manage",
  features: [],
  input: z.object({ kind: z.enum(KINDS), id: z.string().min(1).max(100) }),
  async execute(ctx, { kind, id }) {
    const { db, actor } = ctx;
    if (kind === "stripe") {
      const res = await new StripeCatalogAdapter(db).getProduct(actor.orgId, id);
      if (!res.ok) throw new SkillError("Produto do Stripe não encontrado.");
      const p = res.value;
      return { id: p.id, kind, title: p.name, description: p.description, priceBrl: p.defaultPrice ? brl(p.defaultPrice.unitAmount) : null, recurring: p.defaultPrice?.recurring ?? null };
    }
    if (!z.uuid().safeParse(id).success) throw new SkillError("Item não encontrado.");

    if (kind === "service") {
      const { data } = await db.from("services").select("id, name, description, price_cents, duration_minutes, capacity, active").eq("organization_id", actor.orgId).eq("id", id).maybeSingle();
      if (!data) throw new SkillError("Serviço não encontrado.");
      return { ...data, kind, priceBrl: data.price_cents == null ? null : brl(data.price_cents), price_cents: undefined };
    }

    if (kind === "digital_product") {
      const { data } = await db
        .from("digital_products")
        .select("id, title, description, price_brl, payment_type, billing_cycle, active, file_name, created_at")
        .eq("organization_id", actor.orgId)
        .eq("id", id)
        .is("archived_at", null)
        .maybeSingle();
      if (!data) throw new SkillError("Produto não encontrado.");
      const [{ count: sold }, extras] = await Promise.all([
        db.from("digital_product_purchases").select("id", { count: "exact", head: true }).eq("product_id", id).in("status", ["active", "past_due"]),
        orderBumps(ctx, "digital_product", id),
      ]);
      return { ...data, kind, priceBrl: Number(data.price_brl ?? 0), price_brl: undefined, sold: sold ?? 0, orderBumps: extras };
    }

    const { data } = await db
      .from("courses")
      .select("id, title, description, price_brl, payment_type, active, created_at, course_modules(title, position, course_lessons(title, position))")
      .eq("organization_id", actor.orgId)
      .eq("id", id)
      .is("archived_at", null)
      .maybeSingle();
    if (!data) throw new SkillError("Curso não encontrado.");
    const [{ count: students }, extras] = await Promise.all([
      db.from("course_enrollments").select("id", { count: "exact", head: true }).eq("course_id", id).eq("status", "active"),
      orderBumps(ctx, "course", id),
    ]);
    return { ...data, kind, priceBrl: Number(data.price_brl ?? 0), price_brl: undefined, students: students ?? 0, orderBumps: extras };
  },
});

async function orderBumps(ctx: AssistantContext, sourceKind: string, sourceId: string) {
  const { data } = await ctx.db
    .from("checkout_extras")
    .select("extra_kind, extra_id, price_brl, position")
    .eq("organization_id", ctx.actor.orgId)
    .eq("source_kind", sourceKind)
    .eq("source_id", sourceId)
    .order("position");
  return (data ?? []).map((r) => ({ kind: r.extra_kind, id: r.extra_id, priceBrl: Number(r.price_brl ?? 0) }));
}

export const listCoupons = defineSkill({
  name: "list_coupons",
  description:
    "Lists the store's discount coupons: code, percent or BRL off, what it applies to (null = everything), uses so " +
    "far, usage limit, expiry and whether it is active.",
  kind: "read",
  permission: "org.manage",
  features: ["creator_store"],
  input: z.object({ onlyActive: z.boolean().optional() }),
  async execute(ctx, { onlyActive }) {
    let q = ctx.db
      .from("store_discounts")
      .select("id, code, description, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, applies_to_kind, applies_to_id, created_at")
      .eq("organization_id", ctx.actor.orgId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (onlyActive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw new SkillError("Não consegui ler os cupons.");
    return {
      coupons: (data ?? []).map((d) => ({
        id: d.id,
        code: d.code,
        description: d.description,
        percentOff: d.percent_off,
        amountOffBrl: d.amount_off_brl == null ? null : Number(d.amount_off_brl),
        appliesTo: d.applies_to_kind ? { kind: d.applies_to_kind, id: d.applies_to_id } : null,
        uses: d.uses_count ?? 0,
        maxUses: d.max_uses,
        expiresAt: d.expires_at,
        active: d.active,
        expired: !!d.expires_at && new Date(d.expires_at).getTime() < ctx.now.getTime(),
      })),
    };
  },
});
