import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { loadAudienceItems, loadPeople } from "@/application/services/audience";
import { audienceRecipients, type Audience } from "@/lib/audience";
import { BroadcastComposer, type AudienceOption } from "./broadcast-composer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("broadcastComposer");
  return { title: `${t("title")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ to?: string }>;
}

export default async function NewBroadcastPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { to } = await searchParams;
  const auth = await requireOrgAdminWithFeature(orgSlug, "broadcasts");
  if (!auth.ok) notFound();
  const t = await getTranslations("broadcastComposer");
  const db = getAdminClient();
  const [people, items, { data: org }] = await Promise.all([
    loadPeople(db, auth.org.id),
    loadAudienceItems(db, auth.org.id),
    db.from("organizations").select("name, store_display_name").eq("id", auth.org.id).single(),
  ]);
  const count = (a: Audience) => audienceRecipients(people, a).length;
  const options: AudienceOption[] = [
    { value: "all", label: t("audienceAll"), count: count("all") },
    { value: "customers", label: t("audienceCustomers"), count: count("customers") },
    { value: "subscribers", label: t("audienceSubscribers"), count: count("subscribers") },
    ...items
      .map((i) => ({
        value: i.ref,
        label: t(i.kind === "product" ? "audienceProduct" : "audienceCourse", { title: i.title }),
        count: count(i.ref as Audience),
      }))
      .filter((o) => o.count > 0),
  ];
  const initial = options.find((o) => o.value === to)?.value ?? "all";

  return (
    <BroadcastComposer
      orgSlug={orgSlug}
      companyName={(org?.store_display_name as string | null) || (org?.name as string | null) || ""}
      options={options}
      initialAudience={initial}
      items={items.map((i) => ({ ref: i.ref, title: i.title, kind: i.kind, priceBrl: i.priceBrl, imageUrl: i.imageUrl }))}
      unsubscribed={people.filter((p) => p.unsubscribed).length}
    />
  );
}
