import { getTranslations } from "next-intl/server";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getOrgAccess } from "@/lib/authz-server";
import { can } from "@/lib/permissions";
import { isPilotMode } from "@/lib/billing-setup";
import { SettingsTabsNav } from "./settings-tabs-nav";
import type { SettingsTabId } from "./settings-tabs";

/** Configurações: Integrações, Equipe, Assinatura, Uso and Conta under one title, as tabs. */
export default async function AccountLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const t = await getTranslations("settingsTabs");
  const access = await getOrgAccess(orgSlug);
  const admin = can(access?.orgRole, "org.manage");
  const visible: SettingsTabId[] = [
    ...(admin ? (["integracoes"] as const) : []),
    ...(can(access?.orgRole, "team.read") && admin ? (["equipe"] as const) : []),
    ...(access?.isOwner && !isPilotMode() ? (["assinatura"] as const) : []),
    ...(admin ? (["uso"] as const) : []),
    "conta",
  ];

  return (
    <Stack spacing={3}>
      {visible.length > 1 && (
        <div>
          <Typography variant="overline" color="text.secondary" component="p">
            {t("title")}
          </Typography>
          <SettingsTabsNav orgSlug={orgSlug} tabs={visible} />
        </div>
      )}
      <div>{children}</div>
    </Stack>
  );
}
