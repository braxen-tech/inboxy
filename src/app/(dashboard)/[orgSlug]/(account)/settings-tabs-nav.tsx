"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { CreditCard, Gauge, Plug, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { SETTINGS_TABS, settingsTabFor, type SettingsTabId } from "./settings-tabs";

const ICONS: Record<SettingsTabId, LucideIcon> = {
  integracoes: Plug,
  equipe: UsersRound,
  assinatura: CreditCard,
  uso: Gauge,
  conta: UserRound,
};

export function SettingsTabsNav({ orgSlug, tabs }: { orgSlug: string; tabs: SettingsTabId[] }) {
  const t = useTranslations("settingsTabs");
  const current = settingsTabFor(usePathname() ?? "");
  return (
    <Tabs
      value={current && tabs.includes(current) ? current : false}
      variant="scrollable"
      allowScrollButtonsMobile
      aria-label={t("title")}
      sx={{ borderBottom: 1, borderColor: "divider", minHeight: 44, "& .MuiTab-root": { minHeight: 44, textTransform: "none" } }}
    >
      {SETTINGS_TABS.filter((s) => tabs.includes(s.id)).map((s) => {
        const Icon = ICONS[s.id];
        return (
          <Tab
            key={s.id}
            value={s.id}
            component={NextLink}
            href={`/${orgSlug}/${s.href}`}
            iconPosition="start"
            icon={<Icon size={16} aria-hidden />}
            label={t(`tab_${s.id}`)}
          />
        );
      })}
    </Tabs>
  );
}
