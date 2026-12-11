"use client";

import { saveUserLocale } from "@/app/locale-actions";
import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useLocale, useTranslations } from "next-intl";
import { useTheme as useColorMode } from "next-themes";
import {
  BarChart3,
  Bot,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  GraduationCap,
  LayoutGrid,
  LogOut,

  Menu,
  MessagesSquare,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  Tag,
  Users,
  UsersRound,
  Wallet,
  X,
  Contact,
  ListChecks,
  House,
  Gauge,
  TicketPercent,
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
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { styled, type CSSObject, type Theme } from "@mui/material/styles";
import { routing } from "@/i18n/routing";
import { BRAND } from "@/theme/mui-theme";

const DRAWER_WIDTH = 256;
const MINI_WIDTH = 72;

export interface NavOptions {
  role: "admin" | "agent";
  isOwner: boolean;
  billingEnabled: boolean;
  /** Features of the company's plan: the menu only lists what it can use. */
  features: readonly string[];
  unassignedCount: number;
  /** Required "Primeiros passos" still open (admins). */
  setupPending: number;
}

interface DashboardShellProps {
  orgSlug: string;
  orgName: string;
  role: "admin" | "agent";
  isOwner: boolean;
  billingEnabled?: boolean;
  features?: readonly string[];
  unassignedCount?: number;
  setupPending?: number;
  /** Braxen staff: shows a shortcut to /admin. */
  isPlatformAdmin?: boolean;
  /** Whole days left in the free trial (null when not trialing). */
  trialDaysLeft?: number | null;
  children: React.ReactNode;
}

type Icon = React.ComponentType<{ className?: string; size?: number }>;

type NavItem = {
  href: string;
  label: string;
  icon: Icon;
  subItems?: Array<{ href: string; label: string; icon: Icon }>;
  /** Label of the parent's own page in its sub-list (defaults to the parent label). */
  overviewLabel?: string;
  badge?: number;
};

/**
 * The menu follows what people do, not which product line a screen came from: talk to people, follow them up,
 * sell, run the public page, manage the account. Shared screens (Leads, Clientes, Produtos) live once, in the job
 * they serve. Every item still depends only on the plan's features (plus per-company exceptions).
 */
function buildNavGroups(t: ReturnType<typeof useTranslations<"nav">>, nav: NavOptions) {
  const isAdmin = nav.role === "admin";
  const has = (...keys: string[]) => keys.some((k) => nav.features.includes(k));
  const channels = has("whatsapp", "telegram", "instagram");
  const sells = has("digital_products", "courses", "mentoring");

  // Everything sold, in one place: the first available kind is the item's own page, the rest are sub-items.
  type SubItem = { href: string; label: string; icon: Icon };
  const productPages: SubItem[] = isAdmin
    ? [
        ...(has("digital_products") ? [{ href: "products", label: t("digitalProducts"), icon: Package }] : []),
        ...(has("courses") ? [{ href: "courses", label: t("courses"), icon: GraduationCap }] : []),
        ...(has("mentoring") ? [{ href: "mentoring", label: t("mentoring"), icon: Calendar }] : []),
        ...(has("store") ? [{ href: "catalog", label: t("chatProducts"), icon: Tag }] : []),
      ]
    : [];
  const [firstProduct, ...moreProducts] = productPages;

  const groups: { label: string; items: (NavItem | false | undefined)[] }[] = [
    {
      label: t("conversations"),
      items: [
        isAdmin && { href: "home", label: t("home"), icon: House },
        channels && isAdmin && {
          href: "getting-started",
          label: t("gettingStarted"),
          icon: ListChecks,
          badge: nav.setupPending,
        },
        has("inbox") && { href: "inbox", label: t("inbox"), icon: MessagesSquare, badge: nav.unassignedCount },
        isAdmin && { href: "agent", label: t("aiAgent"), icon: Bot },
      ],
    },
    {
      label: t("relationship"),
      items: [
        isAdmin && has("leads") && { href: "leads", label: t("leads"), icon: Contact },
        isAdmin && (sells || has("broadcasts")) && { href: "customers", label: t("customers"), icon: Users },
      ],
    },
    {
      label: t("sales"),
      items: [
        firstProduct && {
          href: firstProduct.href,
          label: t("products"),
          overviewLabel: firstProduct.label,
          icon: Package,
          subItems: moreProducts,
        },
        isAdmin && sells && has("creator_store") && { href: "store/discounts", label: t("coupons"), icon: TicketPercent },
        isAdmin && (sells || has("chat_payments", "store")) && { href: "finances", label: t("finances"), icon: Wallet },
      ],
    },
    {
      label: t("yourPage"),
      items: [
        isAdmin &&
          has("creator_store") && {
            href: "store",
            label: t("myPage"),
            overviewLabel: t("overview"),
            icon: Store,
            subItems: [
              { href: "/editor/{org}", label: t("editPage"), icon: LayoutGrid },
              { href: "store/analytics", label: t("analytics"), icon: BarChart3 },
            ],
          },
      ],
    },
    {
      label: t("account"),
      items: [
        isAdmin && { href: "integrations", label: t("integrations"), icon: Plug },
        isAdmin && { href: "team", label: t("team"), icon: UsersRound },
        isAdmin && { href: "usage", label: t("usage"), icon: Gauge },
        nav.isOwner && nav.billingEnabled && { href: "billing", label: t("billing"), icon: CreditCard },
        { href: "settings", label: t("settings"), icon: Settings },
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
// Native MUI pieces: mini-variant Drawer (openedMixin / closedMixin) and nested
// lists with Collapse, styled only by the theme.
// ---------------------------------------------------------------------------

const openedMixin = (theme: Theme): CSSObject => ({
  width: DRAWER_WIDTH,
  transition: theme.transitions.create("width", {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.enteringScreen,
  }),
  overflowX: "hidden",
});

const closedMixin = (theme: Theme): CSSObject => ({
  width: MINI_WIDTH,
  transition: theme.transitions.create("width", {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  overflowX: "hidden",
});

const MiniDrawer = styled(Drawer, { shouldForwardProp: (prop) => prop !== "open" })(({ theme }) => ({
  width: DRAWER_WIDTH,
  flexShrink: 0,
  whiteSpace: "nowrap",
  boxSizing: "border-box",
  "& .MuiDrawer-paper": { position: "relative", height: "100vh" },
  variants: [
    {
      props: ({ open }) => open,
      style: { ...openedMixin(theme), "& .MuiDrawer-paper": openedMixin(theme) },
    },
    {
      props: ({ open }) => !open,
      style: { ...closedMixin(theme), "& .MuiDrawer-paper": closedMixin(theme) },
    },
  ],
}));

/** Wraps an item in a tooltip only in mini mode (where the label is hidden). */
function MiniTooltip({ mini, title, children }: { mini: boolean; title: string; children: React.ReactElement }) {
  if (!mini) return children;
  return (
    <Tooltip title={title} placement="right">
      {children}
    </Tooltip>
  );
}

const itemButtonSx = (mini: boolean) => ({
  minHeight: 44,
  px: 2.5,
  justifyContent: mini ? "center" : "initial",
});

const itemIconSx = (mini: boolean) => ({
  minWidth: 0,
  mr: mini ? "auto" : 2,
  justifyContent: "center",
});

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
        // In mini mode every group is shown (there's no header to reopen it).
        const groupOpen = mini || !collapsedGroups.has(group.label);

        return (
          <Box key={group.label}>
            {gi > 0 && <Divider />}
            <List>
              {!mini && (
                <ListItemButton onClick={() => toggleGroup(group.label)} aria-expanded={groupOpen} sx={{ px: 2.5 }}>
                  <ListItemText
                    primary={group.label}
                    slotProps={{ primary: { variant: "overline", color: "text.secondary" } }}
                  />
                  {groupOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </ListItemButton>
              )}
              <Collapse in={groupOpen} timeout="auto" unmountOnExit>
                <List disablePadding>
                  {group.items.map(({ href, label, overviewLabel, icon: ItemIcon, subItems, badge }) => {
                    const path = `/${orgSlug}/${href}`;
                    const toPath = (h: string) => (h.startsWith("/") ? h.replace("{org}", orgSlug) : `/${orgSlug}/${h}`);
                    const subList = subItems?.length ? [{ href, label: overviewLabel ?? label, icon: ItemIcon }, ...subItems] : [];
                    // A parent counts as active when the page is its own or one of its children's.
                    const active = isPathActive(pathname, path) || subList.some((s) => isPathActive(pathname, toPath(s.href)));
                    const hasSub = !mini && subList.length > 0;
                    // Open by default on its own pages (the stored "!href" closes it there); elsewhere only when opened.
                    const toggleKey = active ? `!${href}` : href;
                    const subOpen = hasSub && (active ? !expandedItems.has(toggleKey) : expandedItems.has(href));
                    const icon = badge ? (
                      <Badge badgeContent={badge} color="primary" max={99} invisible={!mini}>
                        <ItemIcon size={20} aria-hidden />
                      </Badge>
                    ) : (
                      <ItemIcon size={20} aria-hidden />
                    );

                    return (
                      <Box key={href}>
                        <ListItem disablePadding sx={{ display: "block" }}>
                          <MiniTooltip mini={mini} title={label}>
                            {hasSub ? (
                              <ListItemButton
                                onClick={() => toggleItem(toggleKey)}
                                selected={active && !subOpen}
                                aria-expanded={subOpen}
                                sx={itemButtonSx(mini)}
                              >
                                <ListItemIcon sx={itemIconSx(mini)}>{icon}</ListItemIcon>
                                <ListItemText primary={label} />
                                {subOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </ListItemButton>
                            ) : (
                              <ListItemButton
                                component={Link}
                                href={path}
                                onClick={onNavigate}
                                selected={active}
                                aria-label={mini ? label : undefined}
                                sx={itemButtonSx(mini)}
                              >
                                <ListItemIcon sx={itemIconSx(mini)}>{icon}</ListItemIcon>
                                <ListItemText primary={label} sx={{ opacity: mini ? 0 : 1 }} />
                                {!mini && !!badge && <Chip size="small" color="primary" label={badge > 99 ? "99+" : badge} />}
                              </ListItemButton>
                            )}
                          </MiniTooltip>
                        </ListItem>

                        {hasSub && (
                          <Collapse in={subOpen} timeout="auto" unmountOnExit>
                            <List component="div" disablePadding>
                              {subList.map(
                                ({ href: subHref, label: subLabel, icon: SubIcon }) => {
                                  const subPath = toPath(subHref);
                                  return (
                                    <ListItemButton
                                      key={subHref}
                                      component={Link}
                                      href={subPath}
                                      onClick={onNavigate}
                                      selected={
                                        subHref === href ? pathname === subPath : isPathActive(pathname, subPath)
                                      }
                                      sx={{ pl: 4 }}
                                    >
                                      <ListItemIcon><SubIcon size={18} aria-hidden /></ListItemIcon>
                                      <ListItemText primary={subLabel} />
                                    </ListItemButton>
                                  );
                                },
                              )}
                            </List>
                          </Collapse>
                        )}
                      </Box>
                    );
                  })}
                </List>
              </Collapse>
            </List>
          </Box>
        );
      })}
    </Box>
  );
}

function FooterActions({ mini }: { mini: boolean }) {
  const tCommon = useTranslations("common");
  const tShell = useTranslations("shell");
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
    startTransition(async () => {
      await saveUserLocale(next);
      router.refresh();
    });
  }

  return (
    <List>
      <ListItem disablePadding sx={{ display: "block" }}>
        <MiniTooltip mini={mini} title={tCommon("sair")}>
          <ListItemButton onClick={signOut} sx={itemButtonSx(mini)} aria-label={mini ? tCommon("sair") : undefined}>
            <ListItemIcon sx={itemIconSx(mini)}><LogOut size={20} aria-hidden /></ListItemIcon>
            <ListItemText primary={tCommon("sair")} sx={{ opacity: mini ? 0 : 1 }} />
          </ListItemButton>
        </MiniTooltip>
      </ListItem>
      <Box sx={{ display: "flex", flexDirection: mini ? "column" : "row", alignItems: "center", gap: 0.5, px: mini ? 0 : 1.5 }}>
        <Tooltip title={tShell("language")} placement={mini ? "right" : "top"}>
          <IconButton size="small" onClick={cycleLocale} sx={{ fontSize: 12, fontWeight: 700, width: 34, height: 34 }}>
            {locale.toUpperCase()}
          </IconButton>
        </Tooltip>
        <Tooltip title={isDark ? tShell("lightTheme") : tShell("darkTheme")} placement={mini ? "right" : "top"}>
          <IconButton size="small" onClick={() => setTheme(isDark ? "light" : "dark")}>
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
  const tShell = useTranslations("shell");

  return (
    <Box sx={{ display: "flex", height: "100%", flexDirection: "column", overflowX: "hidden" }}>
      <Toolbar sx={{ gap: 1, justifyContent: mini ? "center" : "flex-start", px: mini ? 0 : 2 }} disableGutters>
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
              <Typography noWrap variant="caption" color="text.secondary" component="p">{orgName}</Typography>
            </Box>
          </Box>
        )}
        {onToggleMini && (
          <Tooltip title={mini ? tShell("expand") : tShell("collapse")} placement="right">
            <IconButton onClick={onToggleMini} aria-label={mini ? tShell("expand") : tShell("collapse")}>
              {mini ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </IconButton>
          </Tooltip>
        )}
        {onClose && (
          <IconButton aria-label={tNav("closeMenu")} onClick={onClose}>
            <X size={20} />
          </IconButton>
        )}
      </Toolbar>
      <Divider />

      <Box sx={{ minHeight: 0, flex: 1, overflowY: "auto", overflowX: "hidden" }}>
        <NavList orgSlug={orgSlug} pathname={pathname} nav={nav} mini={mini} onNavigate={onNavigate} />
        {isPlatformAdmin && (
          <>
            <Divider />
            <List>
              <ListItem disablePadding sx={{ display: "block" }}>
                <MiniTooltip mini={mini} title="Master admin">
                  <ListItemButton
                    component={Link}
                    href="/admin"
                    onClick={onNavigate}
                    sx={itemButtonSx(mini)}
                    aria-label={mini ? "Master admin" : undefined}
                  >
                    <ListItemIcon sx={itemIconSx(mini)}><ShieldCheck size={20} aria-hidden /></ListItemIcon>
                    <ListItemText primary="Master admin" sx={{ opacity: mini ? 0 : 1 }} />
                  </ListItemButton>
                </MiniTooltip>
              </ListItem>
            </List>
          </>
        )}
      </Box>

      <Divider />
      <FooterActions mini={mini} />
    </Box>
  );
}

export function DashboardShell({
  orgSlug,
  orgName,
  role,
  isOwner,
  billingEnabled = true,
  features = [],
  unassignedCount = 0,
  setupPending = 0,
  isPlatformAdmin = false,
  trialDaysLeft = null,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mini = useStored(MINI_KEY) === "1";
  const tNav = useTranslations("nav");
  const tShell = useTranslations("shell");
  const tDash = useTranslations("dashboard");
  const nav: NavOptions = { role, isOwner, billingEnabled, features, unassignedCount, setupPending };
  // The Inbox is a two-pane workspace: let it use the full width.
  const fullWidth = isPathActive(pathname, `/${orgSlug}/inbox`);

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: "background.default",
        display: { lg: "flex" },
        // Desktop: the window never scrolls; only <main> does, so the drawer stays fixed.
        height: { lg: "100vh" },
        overflow: { lg: "hidden" },
      }}
    >
      {/* Mobile: temporary drawer, always expanded. */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: "block", lg: "none" }, "& .MuiDrawer-paper": { width: DRAWER_WIDTH, boxSizing: "border-box" } }}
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

      {/* Desktop: native MUI mini-variant drawer. */}
      <MiniDrawer variant="permanent" open={!mini} sx={{ display: { xs: "none", lg: "block" } }}>
        <DrawerContent
          orgSlug={orgSlug}
          orgName={orgName}
          pathname={pathname}
          nav={nav}
          mini={mini}
          isPlatformAdmin={isPlatformAdmin}
          onToggleMini={() => writeStored(MINI_KEY, mini ? "0" : "1")}
        />
      </MiniDrawer>

      <Box sx={{ display: "flex", minWidth: 0, minHeight: 0, flex: 1, flexDirection: "column", height: { lg: "100vh" } }}>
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
          {/* Not on the Inbox: its two panes are sized to the full viewport height. */}
          {trialDaysLeft != null && !fullWidth && (
            <Box
              role="status"
              sx={{ px: { xs: 2, sm: 3 }, py: 1, bgcolor: "primary.50", borderBottom: 1, borderColor: "divider", fontSize: 14, display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}
            >
              <span>
                {trialDaysLeft <= 0 ? tShell("trialToday") : tShell("trialDays", { count: trialDaysLeft })}
              </span>
              {isOwner && (
                <Link href={`/${orgSlug}/billing`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                  {tShell("seeSubscription")}
                </Link>
              )}
            </Box>
          )}
          <Box
            sx={
              fullWidth
                ? { width: "100%", height: { xs: "calc(100vh - 56px)", lg: "100vh" } }
                // Content uses the whole width next to the menu, so it grows when the menu collapses.
                : { width: "100%", px: { xs: 2, sm: 3, lg: 4 }, py: { xs: 3, sm: 4 } }
            }
          >
            {children}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
