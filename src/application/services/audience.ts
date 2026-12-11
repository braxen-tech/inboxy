import type { SupabaseClient } from "@supabase/supabase-js";
import { mergePeople, type Person, type PurchaseFact } from "@/lib/audience";

type Row = Record<string, unknown>;

function one<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : (v ?? undefined);
}

async function all(query: (from: number, to: number) => PromiseLike<{ data: Row[] | null }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await query(from, from + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Everyone in the company's audience: buyers, page subscribers, and who unsubscribed. */
export async function loadPeople(db: SupabaseClient, orgId: string): Promise<Person[]> {
  const [products, courses, subscribers, unsubscribed] = await Promise.all([
    all((a, b) =>
      db
        .from("digital_product_purchases")
        .select("product_id, buyer_email, buyer_name, status, purchased_at, digital_products!inner(price_brl, organization_id)")
        .eq("digital_products.organization_id", orgId)
        .range(a, b),
    ),
    all((a, b) =>
      db
        .from("course_enrollments")
        .select("course_id, buyer_email, buyer_name, status, enrolled_at, courses!inner(price_brl, organization_id)")
        .eq("courses.organization_id", orgId)
        .range(a, b),
    ),
    all((a, b) => db.from("store_subscribers").select("email, name, created_at").eq("organization_id", orgId).range(a, b)),
    all((a, b) => db.from("email_unsubscribes").select("email").eq("organization_id", orgId).range(a, b)),
  ]);

  const facts: PurchaseFact[] = [
    ...products.map((r) => ({
      email: (r.buyer_email as string | null) ?? null,
      name: (r.buyer_name as string | null) ?? null,
      kind: "product" as const,
      itemId: r.product_id as string,
      priceBrl: Number(one(r.digital_products as Row | Row[])?.price_brl ?? 0),
      status: r.status as string,
      at: r.purchased_at as string,
    })),
    ...courses.map((r) => ({
      email: (r.buyer_email as string | null) ?? null,
      name: (r.buyer_name as string | null) ?? null,
      kind: "course" as const,
      itemId: r.course_id as string,
      priceBrl: Number(one(r.courses as Row | Row[])?.price_brl ?? 0),
      status: r.status as string,
      at: r.enrolled_at as string,
    })),
  ];
  return mergePeople(
    facts,
    subscribers.map((s) => ({ email: s.email as string, name: (s.name as string | null) ?? null, at: s.created_at as string })),
    unsubscribed.map((u) => u.email as string),
  );
}

/** Products and courses someone bought, to target an e-mail at their buyers. */
export interface AudienceItem {
  ref: string;
  title: string;
  kind: "product" | "course";
  priceBrl: number | null;
  imageUrl: string | null;
}

export async function loadAudienceItems(db: SupabaseClient, orgId: string): Promise<AudienceItem[]> {
  const [{ data: products }, { data: courses }] = await Promise.all([
    db.from("digital_products").select("id, title, price_brl, thumbnail_url").eq("organization_id", orgId).order("created_at", { ascending: false }),
    db.from("courses").select("id, title, price_brl, thumbnail_url").eq("organization_id", orgId).order("created_at", { ascending: false }),
  ]);
  return [
    ...(products ?? []).map((p) => ({ ref: `product:${p.id}`, title: p.title as string, kind: "product" as const, priceBrl: p.price_brl == null ? null : Number(p.price_brl), imageUrl: (p.thumbnail_url as string | null) ?? null })),
    ...(courses ?? []).map((c) => ({ ref: `course:${c.id}`, title: c.title as string, kind: "course" as const, priceBrl: c.price_brl == null ? null : Number(c.price_brl), imageUrl: (c.thumbnail_url as string | null) ?? null })),
  ];
}
