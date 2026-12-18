/** Tabs of Configurações; each is its own route, so old links keep working. */
export const SETTINGS_TABS = [
  { id: "integracoes", href: "integrations" },
  { id: "equipe", href: "team" },
  { id: "assinatura", href: "billing" },
  { id: "uso", href: "usage" },
  { id: "conta", href: "settings" },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

/** Which tab a dashboard path belongs to ("/acme/billing?x" → "assinatura"). */
export function settingsTabFor(pathname: string): SettingsTabId | null {
  const section = pathname.split("?")[0].split("/")[2];
  return SETTINGS_TABS.find((t) => t.href === section)?.id ?? null;
}
