import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { loadPeople } from "@/application/services/audience";
import { CustomersHub, type BroadcastRow } from "./customers-hub";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("customersHub");
  return { title: `${t("title")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string; sent?: string }>;
}

/** Everyone who bought or subscribed, and the e-mails sent to them: one place for the company's audience. */
export default async function CustomersPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { tab, sent } = await searchParams;
  const auth = await requireOrgAdminWithFeature(orgSlug, "digital_products", "courses", "mentoring", "broadcasts");
  if (!auth.ok) notFound();
  const db = getAdminClient();
  const [people, { data: broadcasts }] = await Promise.all([
    loadPeople(db, auth.org.id),
    db
      .from("email_broadcasts")
      .select("id, subject, status, audience_label, recipient_count, failed_count, sent_at, created_at, scheduled_at")
      .eq("organization_id", auth.org.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  return (
    <CustomersHub
      orgSlug={orgSlug}
      initialTab={tab === "emails" ? "emails" : "people"}
      justSent={sent === "1" ? "sent" : sent === "scheduled" ? "scheduled" : null}
      canEmail={auth.org.features.includes("broadcasts")}
      people={people}
      broadcasts={(broadcasts ?? []) as BroadcastRow[]}
    />
  );
}
