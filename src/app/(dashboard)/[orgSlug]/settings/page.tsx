import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgPermission } from "@/lib/authz-server";
import { hasPasswordLogin } from "@/application/services/account";
import { AI_LANGUAGES } from "@/lib/form-schemas";
import { emailEnabled, sanitizeEmailPrefs, TOGGLEABLE_EVENT_TYPES } from "@/lib/notifications";
import { NotificationPrefsForm, OrgSettingsForm, PasswordForm, ProfileForm } from "./settings-forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_settings")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

/** Personal account (everyone) and company settings (admins). */
export default async function SettingsPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgPermission(orgSlug, "profile.manage");
  if (!auth.ok) notFound();
  const db = getAdminClient();
  const [t, locale, { data: profile }, { data: org }, hasPassword] = await Promise.all([
    getTranslations("settings"),
    getLocale(),
    db.from("users").select("name").eq("id", auth.user.id).maybeSingle(),
    db.from("organizations").select("name, slug, language, notification_email_prefs").eq("id", auth.org.id).single(),
    hasPasswordLogin(auth.user.id),
  ]);
  if (!org) notFound();
  const isAdmin = auth.role === "admin";
  const emailPrefs = sanitizeEmailPrefs(org.notification_email_prefs);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const language = (AI_LANGUAGES as readonly string[]).includes(org.language as string) ? (org.language as string) : "pt-BR";

  return (
    <Stack spacing={3} sx={{ maxWidth: 760 }}>
      <div>
        <Typography variant="h5">{t("title")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {isAdmin ? t("descriptionAdmin") : t("description")}
        </Typography>
      </div>
      <ProfileForm
        orgSlug={orgSlug}
        name={(profile?.name as string | null) ?? (auth.user.user_metadata?.full_name as string | undefined) ?? ""}
        email={auth.user.email ?? ""}
        locale={locale}
      />
      <PasswordForm orgSlug={orgSlug} hasPassword={hasPassword} />
      {isAdmin && (
        <OrgSettingsForm
          orgSlug={orgSlug}
          name={org.name as string}
          slug={org.slug as string}
          pageUrl={`${appUrl}/s/${org.slug}`}
          language={language}
        />
      )}
      {isAdmin && (
        <NotificationPrefsForm
          orgSlug={orgSlug}
          events={TOGGLEABLE_EVENT_TYPES.map((type) => ({ type, enabled: emailEnabled(type, emailPrefs) }))}
        />
      )}
    </Stack>
  );
}
