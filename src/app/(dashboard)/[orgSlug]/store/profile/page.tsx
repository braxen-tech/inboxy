import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/get-org";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { MarketingTracking } from "@/components/marketing/marketing-tracking";
import { StorePerfilEditor } from "../perfil-editor";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ welcome?: string }>;
}

export default async function StoreProfilePage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { welcome } = await searchParams;
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const db = getAdminClient();
  const { data: socialLinks } = await db
    .from("store_social_links")
    .select("*")
    .eq("organization_id", org.id)
    .order("position", { ascending: true });

  return (
    <>
      {/* Back from the plan checkout: the creator's trial started (ad conversion, only with cookie consent). */}
      {welcome && <MarketingTracking banner={false} event="StartTrial" />}
      <StorePerfilEditor
      orgSlug={orgSlug}
      initialDisplayName={org.store_display_name ?? ""}
      initialBio={org.store_bio ?? ""}
      initialPhotoUrl={org.store_photo_url ?? ""}
      initialSocialLinks={socialLinks ?? []}
      />
    </>
  );
}
