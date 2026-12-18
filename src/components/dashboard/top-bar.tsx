"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useLocale, useTranslations } from "next-intl";
import { useTheme as useColorMode } from "next-themes";
import { Languages, LogOut, Moon, Search, Settings, Sparkles, Sun } from "lucide-react";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Dialog from "@mui/material/Dialog";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Typography from "@mui/material/Typography";
import { saveUserLocale } from "@/app/locale-actions";
import { routing } from "@/i18n/routing";
import { NotificationBell, type BellRealtime } from "@/components/notifications/notification-bell";
import { AssistantButton, openAssistant } from "@/components/assistant/assistant-panel";

export type SearchEntry = { href: string; label: string; group: string; icon: React.ComponentType<{ className?: string; size?: number }> };

/** Page link of a menu entry: relative ones live under the org, absolute ones may carry {org}. */
export function resolveNavHref(orgSlug: string, href: string): string {
  return href.startsWith("/") ? href.replace("{org}", orgSlug) : `/${orgSlug}/${href}`;
}

/** Accent-insensitive match on every word of the query. */
export function matchesQuery(label: string, query: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const l = norm(label);
  return norm(query).split(/\s+/).filter(Boolean).every((w) => l.includes(w));
}

function initials(name: string | null | undefined, email: string | null | undefined): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (name && parts[1] ? parts[1][0] : "")).toUpperCase();
}

/** Search box (⌘K / Ctrl+K) that jumps to any page of the panel. */
function CommandPalette({ open, onClose, entries }: { open: boolean; onClose: () => void; entries: SearchEntry[] }) {
  const t = useTranslations("shell");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(() => (query ? entries.filter((e) => matchesQuery(`${e.label} ${e.group}`, query)) : entries).slice(0, 12), [entries, query]);

  const tAssistant = useTranslations("assistant");
  // Typed something: the last option asks the panel assistant.
  const askIndex = query.trim() ? results.length : -1;

  function go(e: SearchEntry | undefined) {
    if (!e) return;
    onClose();
    setQuery("");
    router.push(e.href);
  }

  function ask() {
    const q = query.trim();
    onClose();
    setQuery("");
    openAssistant(q);
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { alignSelf: "flex-start", mt: "12vh", borderRadius: 3 } } }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
        <Search size={18} aria-hidden />
        <InputBase
          autoFocus
          fullWidth
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, askIndex >= 0 ? askIndex : results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              if (active === askIndex || (results.length === 0 && askIndex >= 0)) ask();
              else go(results[active]);
            }
          }}
          inputProps={{ "aria-label": t("search") }}
        />
      </Box>
      <Box role="listbox" sx={{ maxHeight: 380, overflowY: "auto", py: 1 }}>
        {results.length === 0 && askIndex < 0 && (
          <Typography sx={{ px: 2, py: 2 }} color="text.secondary" variant="body2">
            {t("searchEmpty")}
          </Typography>
        )}
        {results.map((e, i) => (
          <ListItemButton key={e.href} selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(e)} role="option" aria-selected={i === active}>
            <ListItemIcon>
              <e.icon size={18} />
            </ListItemIcon>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography noWrap variant="body2" sx={{ fontWeight: 500 }}>
                {e.label}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              {e.group}
            </Typography>
          </ListItemButton>
        ))}
        {askIndex >= 0 && (
          <ListItemButton selected={active === askIndex} onMouseEnter={() => setActive(askIndex)} onClick={ask} role="option" aria-selected={active === askIndex}>
            <ListItemIcon>
              <Sparkles size={18} />
            </ListItemIcon>
            <Typography noWrap variant="body2" sx={{ fontWeight: 500 }}>
              {tAssistant("askFromSearch", { query: query.trim() })}
            </Typography>
          </ListItemButton>
        )}
      </Box>
    </Dialog>
  );
}

/**
 * Right side of the top bar, on every screen size: search (⌘K) and the account menu (profile, theme, language,
 * sign out). The left menu keeps only the panel's areas.
 */
export function TopBarActions({
  orgSlug,
  userName,
  email,
  entries,
  compact = false,
  unreadNotifications = 0,
  notificationsRealtime = null,
}: {
  orgSlug: string;
  userName?: string | null;
  email?: string | null;
  entries: SearchEntry[];
  /** Bell badge on first paint (the bell refreshes it). */
  unreadNotifications?: number;
  /** Live bell (Supabase Realtime). */
  notificationsRealtime?: BellRealtime | null;
  /** Mobile: search as an icon instead of a box. */
  compact?: boolean;
}) {
  const t = useTranslations("shell");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const locale = useLocale();
  const [, startTransition] = useTransition();
  const { resolvedTheme, setTheme } = useColorMode();
  const isDark = resolvedTheme === "dark";
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const isMac = useRef(false);

  useEffect(() => {
    isMac.current = /Mac|iPhone|iPad/.test(navigator.platform);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function signOut() {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.reset();
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/api/auth/signout";
    document.body.appendChild(form);
    form.submit();
  }

  function cycleLocale() {
    const locales = routing.locales as readonly string[];
    const next = locales[(locales.indexOf(locale) + 1) % locales.length];
    document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; SameSite=Lax`;
    startTransition(async () => {
      await saveUserLocale(next);
      router.refresh();
    });
  }

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: compact ? "none" : 1 }}>
      {compact ? (
        <IconButton aria-label={t("search")} onClick={() => setSearchOpen(true)}>
          <Search size={20} />
        </IconButton>
      ) : (
        <ButtonBase
          onClick={() => setSearchOpen(true)}
          sx={{
            justifyContent: "flex-start",
            gap: 1.25,
            width: "100%",
            maxWidth: 420,
            px: 1.5,
            height: 36,
            borderRadius: 2,
            border: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
            color: "text.secondary",
            fontSize: 14,
          }}
        >
          <Search size={16} aria-hidden />
          <Box component="span" sx={{ flex: 1, textAlign: "left" }}>
            {t("searchPlaceholder")}
          </Box>
          <Box component="kbd" sx={{ fontFamily: "inherit", fontSize: 12, px: 0.75, py: 0.25, borderRadius: 1, border: 1, borderColor: "divider" }}>
            ⌘K
          </Box>
        </ButtonBase>
      )}
      {!compact && <Box sx={{ flex: 1 }} />}

      <AssistantButton />

      <NotificationBell orgSlug={orgSlug} initialUnread={unreadNotifications} realtime={notificationsRealtime} />

      <IconButton aria-label={t("accountMenu")} onClick={(e) => setMenuAnchor(e.currentTarget)} sx={{ p: 0.5 }}>
        <Avatar sx={{ width: 32, height: 32, fontSize: 13, fontWeight: 700, bgcolor: "primary.main" }}>{initials(userName, email)}</Avatar>
      </IconButton>
      <Menu
        anchorEl={menuAnchor}
        open={!!menuAnchor}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { minWidth: 240, mt: 1 } } }}
      >
        <Box sx={{ px: 2, py: 1.25 }}>
          {userName && (
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {userName}
            </Typography>
          )}
          {email && (
            <Typography variant="caption" color="text.secondary" noWrap component="p">
              {email}
            </Typography>
          )}
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            router.push(`/${orgSlug}/settings`);
          }}
        >
          <ListItemIcon><Settings size={18} /></ListItemIcon>
          {t("profileAndSettings")}
        </MenuItem>
        <MenuItem onClick={() => setTheme(isDark ? "light" : "dark")}>
          <ListItemIcon>{isDark ? <Sun size={18} /> : <Moon size={18} />}</ListItemIcon>
          {isDark ? t("lightTheme") : t("darkTheme")}
        </MenuItem>
        <MenuItem onClick={cycleLocale}>
          <ListItemIcon><Languages size={18} /></ListItemIcon>
          {t("language")}: {locale.toUpperCase()}
        </MenuItem>
        <Divider />
        <MenuItem onClick={signOut}>
          <ListItemIcon><LogOut size={18} /></ListItemIcon>
          {tCommon("sair")}
        </MenuItem>
      </Menu>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} entries={entries} />
    </Box>
  );
}
