"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useLocale, useTranslations } from "next-intl";
import { useTheme as useColorMode } from "next-themes";
import {
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Mail,
  Menu,
  MessagesSquare,
  Moon,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  Tag,
  User,
  Users,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import AppBar from "@mui/material/AppBar";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { Theme } from "@mui/material/styles";
import type { SystemStyleObject } from "@mui/system";
import { routing } from "@/i18n/routing";
import { BRAND } from "@/theme/mui-theme";

const DRAWER_WIDTH = 256;
const MINI_WIDTH = 72;

export interface NavOptions {
  role: "admin" | "agent";
  isOwner: boolean;
  billingEnabled: boolean;
  modules: readonly ("atendimento" | "criador")[];
  unassignedCount: number;
}

interface DashboardShellProps {
  orgSlug: string;
  orgName: string;
  role: "admin" | "agent";
  isOwner: boolean;
  billingEnabled?: boolean;
  modules?: readonly ("atendimento" | "criador")[];
  unassignedCount?: number;
  /** Braxen staff: shows a shortcut to /admin. */
  isPlatformAdmin?: boolean;
  children: React.ReactNode;
}

type Icon = React.ComponentType<{ className?: string; size?: number }>;

type NavItem = {
  href: string;
  label: string;
  icon: Icon;
  subItems?: Array<{ href: string; label: string; icon: Icon }>;
  badge?: number;
};

function buildNavGroups(t: ReturnType<typeof useTranslations<"nav">>, nav: NavOptions) {
  const isAdmin = nav.role === "admin";
  const atendimento = nav.modules.includes("atendimento");
  const criador = nav.modules.includes("criador");
  const groups: { label: string; items: (NavItem | false)[] }[] = [
    {
      label: t("attendance"),
      items: [
        atendimento && { href: "inbox", label: t("inbox"), icon: MessagesSquare, badge: nav.unassignedCount },
        atendimento && isAdmin && { href: "kb", label: t("knowledgeBase"), icon: BookOpen },
        atendimento && isAdmin && { href: "agent", label: t("aiAgent"), icon: Bot },
      ],
    },
    {
      // Creator (influencer) product — only for companies with the "criador" module.
      label: t("store"),
      items:
        isAdmin && criador
          ? [
              {
                href: "store",
                label: t("myStore"),
                icon: Store,
                subItems: [
                  { href: "store/profile", label: t("profile"), icon: User },
                  { href: "store/content", label: t("content"), icon: LayoutGrid },
                  { href: "store/analytics", label: t("analytics"), icon: BarChart3 },
                  { href: "store/theme", label: t("theme"), icon: Palette },
                  { href: "store/discounts", label: t("discounts"), icon: Tag },
                ],
              },
              { href: "catalog", label: t("catalog"), icon: Tag },
              { href: "products", label: t("digitalProducts"), icon: Package },
              { href: "courses", label: t("courses"), icon: GraduationCap },
              { href: "mentoring", label: t("mentoring"), icon: Calendar },
              { href: "customers", label: t("customers"), icon: Users },
              { href: "broadcasts", label: t("broadcasts"), icon: Mail },
            ]
          : [],
    },
    {
      label: t("settings"),
      items: [
        isAdmin && { href: "integrations", label: t("integrations"), icon: Plug },
        isAdmin && { href: "team", label: t("team"), icon: UsersRound },
        isAdmin && criador && { href: "finances", label: t("finances"), icon: Wallet },
        nav.isOwner && nav.billingEnabled && { href: "billing", label: t("billing"), icon: CreditCard },
        isAdmin && { href: "settings", label: t("settings"), icon: Settings },
      ],
    },
  ];
  return groups
    .map((g) => ({ label: g.label, items: g.items.filter((i): i is NavItem => Boolean(i)) }))
    .filter((g) => g.items.length > 0);
}

// ---------------------------------------------------------------------------
// Per-browser menu preferences (mini drawer, collapsed groups, expanded items) in
// localStorage, read through useSyncExternalStore so SSR and hydration agree.
// ---------------------------------------------------------------------------

const MINI_KEY = "inboxy:nav-mini";
const COLLAPSED_KEY = "inboxy:collapsed-nav-groups";
const EXPANDED_KEY = "inboxy:expanded-nav-items";

const storeListeners = new Set<() => void>();

function subscribeStore(cb: () => void) {
  storeListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    storeListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // localStorage unavailable — the preference just won't persist
  }
  storeListeners.forEach((l) => l());
}

function useStored(key: string): string | null {
  return useSyncExternalStore(
    subscribeStore,
    () => readStored(key),
    () => null,
  );
}

function parseSet(raw: string | null): Set<string> {
  try {
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function useStoredSet(key: string): [Set<string>, (id: string) => void] {
  const set = parseSet(useStored(key));
  function toggle(id: string) {
    const next = parseSet(readStored(key));
    if (next.has(id)) next.delete(id);
    else next.add(id);
    writeStored(key, JSON.stringify([...next]));
  }
  return [set, toggle];
}

function isPathActive(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

// ---------------------------------------------------------------------------
// Styles: the drawer is always dark (brand ink) with the yellow marker on the active item.
// ---------------------------------------------------------------------------

const MUTED = "rgba(242, 239, 234, 0.62)";
const SUBTLE = "rgba(242, 239, 234, 0.4)";
const DIVIDER = "rgba(242, 239, 234, 0.1)";

const itemSx = (mini: boolean): SystemStyleObject<Theme> => ({
  minHeight: 40,
  borderRadius: 2,
  mx: 1,
  px: mini ? 0 : 1.5,
  justifyContent: mini ? "center" : "flex-start",
  color: MUTED,
  "&:hover": { bgcolor: "rgba(242, 239, 234, 0.06)", color: BRAND.paper },
  "&.Mui-selected, &.Mui-selected:hover": {
    bgcolor: "rgba(242, 239, 234, 0.1)",
    color: BRAND.paper,
    boxShadow: `inset 3px 0 0 ${BRAND.yellow}`,
  },
  "& .MuiListItemIcon-root": {
    minWidth: 0,
    mr: mini ? 0 : 1.5,
    color: "inherit",
    justifyContent: "center",
  },
});

const textProps = { primary: { sx: { fontSize: 14, fontWeight: 500 }, noWrap: true } } as const;

function CountChip({ value }: { value: number }) {
  return (
    <Chip
      size="small"
      label={value > 99 ? "99+" : value}
      sx={{ height: 20, fontSize: 11, fontWeight: 800, bgcolor: BRAND.yellow, color: BRAND.ink }}
    />
  );
}

/** Wraps an item in a tooltip only in mini mode (where the label is hidden). */
function MiniTooltip({ mini, title, children }: { mini: boolean; title: string; children: React.ReactElement }) {
  if (!mini) return children;
  return (
    <Tooltip title={title} placement="right" arrow>
      {children}
    </Tooltip>
  );
}

function NavList({
  orgSlug,
  pathname,
  nav,
  mini,
  onNavigate,
}: {
  orgSlug: string;
  pathname: string;
  nav: NavOptions;
  mini: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations("nav");
  const groups = buildNavGroups(t, nav);
  const [collapsedGroups, toggleGroup] = useStoredSet(COLLAPSED_KEY);
  const [expandedItems, toggleItem] = useStoredSet(EXPANDED_KEY);

  return (
    <Box component="nav">
      {groups.map((group, gi) => {
        const groupHasActive = group.items.some((item) => isPathActive(pathname, `/${orgSlug}/${item.href}`));
        // In mini mode every group is shown (there's no header to reopen it).
        const groupOpen = mini || !collapsedGroups.has(group.label) || groupHasActive;

        return (
          <List
            key={group.label}
            dense
            disablePadding
            sx={{ pb: 1 }}
            subheader={
              mini ? (
                gi > 0 ? <Divider sx={{ borderColor: DIVIDER, mx: 2, my: 1 }} /> : undefined
              ) : (
                <ListSubheader
                  disableSticky
                  component="div"
                  sx={{ bgcolor: "transparent", lineHeight: 1, px: 1, pt: gi > 0 ? 1.5 : 0.5, pb: 0.5 }}
                >
                  <ListItemButton
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={groupOpen}
                    sx={{
                      borderRadius: 1,
                      px: 1.5,
                      py: 0.5,
                      color: SUBTLE,
                      "&:hover": { bgcolor: "transparent", color: MUTED },
                    }}
                  >
                    <ListItemText
                      primary={group.label}
                      slotProps={{
                        primary: {
                          sx: { fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" },
                        },
                      }}
                    />
                    <ChevronDown
                      size={14}
                      aria-hidden
                      style={{ transition: "transform 150ms", transform: groupOpen ? "none" : "rotate(-90deg)" }}
                    />
                  </ListItemButton>
                </ListSubheader>
              )
            }
          >
            <Collapse in={groupOpen} timeout="auto" unmountOnExit>
              {group.items.map(({ href, label, icon: ItemIcon, subItems, badge }) => {
                const path = `/${orgSlug}/${href}`;
                const active = isPathActive(pathname, path);
                const hasSub = !mini && !!subItems?.length;
                const subOpen = hasSub && (expandedItems.has(href) || active);
                const icon =
                  mini && badge ? (
                    <Badge badgeContent={badge} color="secondary" max={99}>
                      <ItemIcon size={18} aria-hidden />
                    </Badge>
                  ) : (
                    <ItemIcon size={18} aria-hidden />
                  );

                return (
                  <Box key={href}>
                    <ListItem
                      disablePadding
                      sx={{ display: "block", mt: 0.25 }}
                      secondaryAction={
                        hasSub ? (
                          <IconButton
                            edge="end"
                            size="small"
                            aria-label={subOpen ? `Recolher ${label}` : `Expandir ${label}`}
                            onClick={() => toggleItem(href)}
                            sx={{ color: MUTED, mr: 0.5 }}
                          >
                            {subOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </IconButton>
                        ) : undefined
                      }
                    >
                      <MiniTooltip mini={mini} title={label}>
                        <ListItemButton
                          component={Link}
                          href={path}
                          onClick={onNavigate}
                          selected={active}
                          aria-label={mini ? label : undefined}
                          sx={{ ...itemSx(mini), ...(hasSub && { pr: 5 }) }}
                        >
                          <ListItemIcon>{icon}</ListItemIcon>
                          {!mini && <ListItemText primary={label} slotProps={textProps} />}
                          {!mini && !!badge && <CountChip value={badge} />}
                        </ListItemButton>
                      </MiniTooltip>
                    </ListItem>

                    {hasSub && (
                      <Collapse in={subOpen} timeout="auto" unmountOnExit>
                        <List dense disablePadding>
                          {subItems!.map(({ href: subHref, label: subLabel, icon: SubIcon }) => {
                            const subPath = `/${orgSlug}/${subHref}`;
                            return (
                              <ListItemButton
                                key={subHref}
                                component={Link}
                                href={subPath}
                                onClick={onNavigate}
                                selected={isPathActive(pathname, subPath)}
                                sx={{ ...itemSx(false), pl: 5, minHeight: 34, mt: 0.25 }}
                              >
                                <ListItemIcon><SubIcon size={15} aria-hidden /></ListItemIcon>
                                <ListItemText primary={subLabel} slotProps={textProps} />
                              </ListItemButton>
                            );
                          })}
                        </List>
                      </Collapse>
                    )}
                  </Box>
                );
              })}
            </Collapse>
          </List>
        );
      })}
    </Box>
  );
}

function FooterActions({ mini }: { mini: boolean }) {
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { resolvedTheme, setTheme } = useColorMode();
  const isDark = resolvedTheme === "dark";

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
    startTransition(() => router.refresh());
  }

  const iconBtnSx = {
    width: 34,
    height: 34,
    color: MUTED,
    "&:hover": { color: BRAND.paper, bgcolor: "rgba(242, 239, 234, 0.06)" },
  };

  return (
    <List dense disablePadding sx={{ py: 1 }}>
      <MiniTooltip mini={mini} title={tCommon("sair")}>
        <ListItemButton onClick={signOut} sx={itemSx(mini)} aria-label={mini ? tCommon("sair") : undefined}>
          <ListItemIcon><LogOut size={18} aria-hidden /></ListItemIcon>
          {!mini && <ListItemText primary={tCommon("sair")} slotProps={textProps} />}
        </ListItemButton>
      </MiniTooltip>
      <Box
        sx={{
          display: "flex",
          flexDirection: mini ? "column" : "row",
          alignItems: "center",
          gap: 0.5,
          px: mini ? 0 : 1.5,
          pt: 0.5,
        }}
      >
        <Tooltip title="Idioma" placement={mini ? "right" : "top"}>
          <IconButton size="small" onClick={cycleLocale} sx={{ ...iconBtnSx, fontSize: 12, fontWeight: 700 }}>
            {locale.toUpperCase()}
          </IconButton>
        </Tooltip>
        <Tooltip title={isDark ? "Tema claro" : "Tema escuro"} placement={mini ? "right" : "top"}>
          <IconButton size="small" onClick={() => setTheme(isDark ? "light" : "dark")} sx={iconBtnSx}>
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </IconButton>
        </Tooltip>
      </Box>
    </List>
  );
}

function DrawerContent({
  orgSlug,
  orgName,
  pathname,
  nav,
  mini,
  isPlatformAdmin,
  onNavigate,
  onClose,
  onToggleMini,
}: {
  orgSlug: string;
  orgName: string;
  pathname: string;
  nav: NavOptions;
  mini: boolean;
  isPlatformAdmin: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  onToggleMini?: () => void;
}) {
  const tNav = useTranslations("nav");

  return (
    <Box sx={{ display: "flex", height: "100%", flexDirection: "column", overflowX: "hidden" }}>
      <Toolbar
        disableGutters
        sx={{
          minHeight: "64px !important",
          px: mini ? 0 : 2,
          gap: 1,
          justifyContent: mini ? "center" : "flex-start",
          borderBottom: `1px solid ${DIVIDER}`,
        }}
      >
        {!mini && (
          <Box
            component={Link}
            href="/"
            onClick={onNavigate}
            sx={{ display: "flex", minWidth: 0, flex: 1, alignItems: "center", gap: 1.25, color: "inherit", textDecoration: "none" }}
          >
            <Box
              aria-hidden
              sx={{
                display: "grid",
                placeItems: "center",
                width: 32,
                height: 32,
                flexShrink: 0,
                borderRadius: "10px 10px 10px 3px",
                bgcolor: BRAND.blue,
                color: "#fff",
                fontFamily: "var(--font-bricolage)",
                fontWeight: 800,
              }}
            >
              i
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 700, fontSize: 15 }}>Inboxy</Typography>
              <Typography noWrap sx={{ fontSize: 12, color: SUBTLE }}>{orgName}</Typography>
            </Box>
          </Box>
        )}
        {onToggleMini && (
          <Tooltip title={mini ? "Expandir menu" : "Recolher menu"} placement="right">
            <IconButton
              onClick={onToggleMini}
              size="small"
              aria-label={mini ? "Expandir menu" : "Recolher menu"}
              sx={{ color: MUTED, "&:hover": { color: BRAND.paper } }}
            >
              {mini ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </IconButton>
          </Tooltip>
        )}
        {onClose && (
          <IconButton aria-label={tNav("closeMenu")} onClick={onClose} size="small" sx={{ color: MUTED }}>
            <X size={20} />
          </IconButton>
        )}
      </Toolbar>

      <Box sx={{ minHeight: 0, flex: 1, overflowY: "auto", overflowX: "hidden", pt: 1.5 }}>
        <NavList orgSlug={orgSlug} pathname={pathname} nav={nav} mini={mini} onNavigate={onNavigate} />
        {isPlatformAdmin && (
          <List dense disablePadding>
            <Divider sx={{ borderColor: DIVIDER, mx: 2, my: 1 }} />
            <MiniTooltip mini={mini} title="Master admin">
              <ListItemButton
                component={Link}
                href="/admin"
                onClick={onNavigate}
                sx={itemSx(mini)}
                aria-label={mini ? "Master admin" : undefined}
              >
                <ListItemIcon><ShieldCheck size={18} aria-hidden /></ListItemIcon>
                {!mini && <ListItemText primary="Master admin" slotProps={textProps} />}
              </ListItemButton>
            </MiniTooltip>
          </List>
        )}
      </Box>

      <Divider sx={{ borderColor: DIVIDER }} />
      <FooterActions mini={mini} />
    </Box>
  );
}

function paperSx(theme: Theme, width: number): SystemStyleObject<Theme> {
  return {
    width,
    boxSizing: "border-box",
    bgcolor: BRAND.ink,
    color: BRAND.paper,
    borderRight: `1px solid ${DIVIDER}`,
    backgroundImage: "none",
    overflowX: "hidden",
    transition: theme.transitions.create("width", {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
    }),
  };
}

export function DashboardShell({
  orgSlug,
  orgName,
  role,
  isOwner,
  billingEnabled = true,
  modules = ["atendimento"],
  unassignedCount = 0,
  isPlatformAdmin = false,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mini = useStored(MINI_KEY) === "1";
  const tNav = useTranslations("nav");
  const tDash = useTranslations("dashboard");
  const nav: NavOptions = { role, isOwner, billingEnabled, modules, unassignedCount };
  // The Inbox is a two-pane workspace: let it use the full width.
  const fullWidth = isPathActive(pathname, `/${orgSlug}/inbox`);
  const desktopWidth = mini ? MINI_WIDTH : DRAWER_WIDTH;

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", display: { lg: "flex" } }}>
      {/* Mobile: temporary drawer, always expanded. */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={(theme) => ({ display: { xs: "block", lg: "none" }, "& .MuiDrawer-paper": paperSx(theme, DRAWER_WIDTH) })}
      >
        <DrawerContent
          orgSlug={orgSlug}
          orgName={orgName}
          pathname={pathname}
          nav={nav}
          mini={false}
          isPlatformAdmin={isPlatformAdmin}
          onNavigate={() => setMobileOpen(false)}
          onClose={() => setMobileOpen(false)}
        />
      </Drawer>

      {/* Desktop: permanent mini-variant drawer (expand / collapse to icons). */}
      <Drawer
        variant="permanent"
        open
        sx={(theme) => ({
          display: { xs: "none", lg: "block" },
          width: desktopWidth,
          flexShrink: 0,
          whiteSpace: "nowrap",
          transition: theme.transitions.create("width", {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.enteringScreen,
          }),
          "& .MuiDrawer-paper": { ...paperSx(theme, desktopWidth), position: "sticky", top: 0, height: "100vh" },
        })}
      >
        <DrawerContent
          orgSlug={orgSlug}
          orgName={orgName}
          pathname={pathname}
          nav={nav}
          mini={mini}
          isPlatformAdmin={isPlatformAdmin}
          onToggleMini={() => writeStored(MINI_KEY, mini ? "0" : "1")}
        />
      </Drawer>

      <Box sx={{ display: "flex", minWidth: 0, flex: 1, flexDirection: "column" }}>
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{ display: { lg: "none" }, bgcolor: "background.default", borderBottom: 1, borderColor: "divider" }}
        >
          <Toolbar sx={{ minHeight: 56, gap: 1.5, px: 2 }} disableGutters>
            <IconButton aria-label={tNav("openMenu")} onClick={() => setMobileOpen(true)} edge="start">
              <Menu size={20} />
            </IconButton>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography noWrap sx={{ fontWeight: 600 }}>Inboxy</Typography>
              <Typography noWrap variant="caption" color="text.secondary" component="p">{orgName}</Typography>
            </Box>
            <Chip size="small" variant="outlined" label={role === "admin" ? tDash("roleAdmin") : tDash("roleAgent")} />
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ flex: 1, overflow: "auto" }}>
          <Box
            sx={
              fullWidth
                ? { width: "100%", height: { xs: "calc(100vh - 56px)", lg: "100vh" } }
                : { mx: "auto", width: "100%", maxWidth: 1024, px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }
            }
          >
            {children}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
