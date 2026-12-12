"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import ListItemButton from "@mui/material/ListItemButton";
import Popover from "@mui/material/Popover";
import Typography from "@mui/material/Typography";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { BellItem } from "@/application/services/notifications";
import { createSupabaseBrowserClient } from "@/infrastructure/repositories/supabase-browser";
import {
  getBellNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
} from "@/app/(dashboard)/[orgSlug]/notification-actions";

/** Fallback when Realtime is off or the socket drops: new notices normally arrive live. */
const POLL_MS = 5 * 60_000;

export interface BellRealtime {
  url: string;
  anonKey: string;
  userId: string;
  orgId: string;
}

function timeAgo(iso: string, locale: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86_400), "day");
}

/** Bell in the top bar: the member's notices (sales, disconnected channels, handoffs...) with read / unread. */
export function NotificationBell({
  orgSlug,
  initialUnread = 0,
  realtime,
}: {
  orgSlug: string;
  initialUnread?: number;
  realtime?: BellRealtime | null;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const router = useRouter();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<BellItem[] | null>(null);
  const [loading, startLoading] = useTransition();

  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      setUnread(await getUnreadNotificationCount(orgSlug));
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [orgSlug]);

  // Live: the recipient's own rows (RLS) as they are inserted.
  const rtUrl = realtime?.url;
  const rtKey = realtime?.anonKey;
  const rtUser = realtime?.userId;
  const rtOrg = realtime?.orgId;
  useEffect(() => {
    if (!rtUrl || !rtKey || !rtUser || !rtOrg) return;
    // The browser client is shared: a fixed channel name would hand back the previous mount's channel, already
    // subscribed, and `.on()` would throw. Each mount gets its own topic. Realtime must never break the page.
    let supabase: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    const onInsert = (payload: { new: Record<string, unknown> }) => {
      const row = payload.new;
      if (row.channel !== "in_app" || row.organization_id !== rtOrg) return;
      const item: BellItem = {
        id: row.id as string,
        type: row.event_type as string,
        title: row.title as string,
        body: (row.body as string | null) ?? null,
        link: (row.link as string | null) ?? null,
        createdAt: row.created_at as string,
        read: Boolean(row.read_at),
      };
      setUnread((n) => n + 1);
      setItems((list) => (list && !list.some((i) => i.id === item.id) ? [item, ...list].slice(0, 20) : list));
    };
    (async () => {
      try {
        supabase = createSupabaseBrowserClient(rtUrl, rtKey);
        // RLS: Realtime must join as the signed-in user, not anon, or it never sees the user's rows.
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token || cancelled) return;
        await supabase.realtime.setAuth(token);
        if (cancelled) return;
        channel = supabase
          .channel(`notifications:${rtUser}:${rtOrg}:${Math.random().toString(36).slice(2, 10)}`)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_user_id=eq.${rtUser}` },
            onInsert,
          )
          .subscribe();
      } catch (err) {
        console.warn("Notifications realtime unavailable; the bell falls back to polling.", err);
      }
    })();
    return () => {
      cancelled = true;
      if (supabase && channel) void supabase.removeChannel(channel).catch(() => undefined);
    };
  }, [rtUrl, rtKey, rtUser, rtOrg]);

  function open(el: HTMLElement) {
    setAnchor(el);
    startLoading(async () => {
      const res = await getBellNotifications(orgSlug);
      if ("error" in res) return;
      setItems(res.items);
      setUnread(res.unread);
    });
  }

  async function openItem(item: BellItem) {
    if (!item.read) {
      setItems((list) => list?.map((i) => (i.id === item.id ? { ...i, read: true } : i)) ?? null);
      setUnread((n) => Math.max(0, n - 1));
      await markNotificationsRead(orgSlug, [item.id]);
    }
    setAnchor(null);
    if (item.link) router.push(item.link);
  }

  async function markAll() {
    setItems((list) => list?.map((i) => ({ ...i, read: true })) ?? null);
    setUnread(0);
    await markNotificationsRead(orgSlug, "all");
  }

  return (
    <>
      <IconButton
        aria-label={unread ? t("bellUnread", { count: unread }) : t("bell")}
        onClick={(e) => open(e.currentTarget)}
      >
        <Badge color="error" badgeContent={unread} max={99} overlap="circular">
          <Bell size={20} />
        </Badge>
      </IconButton>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 380, maxWidth: "calc(100vw - 24px)", mt: 1 } } }}
      >
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", px: 2, py: 1.25 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            {t("title")}
          </Typography>
          {unread > 0 && (
            <Button size="small" onClick={markAll}>
              {t("markAllRead")}
            </Button>
          )}
        </Box>
        <Divider />
        <Box sx={{ maxHeight: 440, overflow: "auto" }}>
          {items === null || (loading && !items.length) ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress size={22} />
            </Box>
          ) : items.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 4, textAlign: "center" }}>
              {t("empty")}
            </Typography>
          ) : (
            items.map((item) => (
              <ListItemButton
                key={item.id}
                onClick={() => openItem(item)}
                sx={{ alignItems: "flex-start", gap: 1.5, py: 1.25, bgcolor: item.read ? undefined : "action.hover" }}
              >
                <Box
                  aria-hidden
                  sx={{ width: 8, height: 8, mt: 0.9, borderRadius: "50%", flex: "none", bgcolor: item.read ? "transparent" : "primary.main" }}
                />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: item.read ? 400 : 600 }}>
                    {item.title}
                  </Typography>
                  {item.body && (
                    <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25 }}>
                      {item.body}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25, opacity: 0.8 }}>
                    {timeAgo(item.createdAt, locale)}
                    {!item.read && <Box component="span" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{` · ${t("unread")}`}</Box>}
                  </Typography>
                </Box>
              </ListItemButton>
            ))
          )}
        </Box>
      </Popover>
    </>
  );
}
