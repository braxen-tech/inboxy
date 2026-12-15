"use client";

import { can, type MemberRole } from "@/lib/permissions";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { ChargeDialog } from "../payments/charge-dialog";
import { ArrowLeft, Bot, CheckCircle2, Hand, Receipt, RotateCcw, Search, Send, StickyNote } from "lucide-react";
import type { ConversationThread, InboxListItem, InboxTab, ThreadMessage } from "@/application/services/inbox";
import {
  assignConversationAction,
  conversationAction,
  getThreadAction,
  listConversationsAction,
  loadOlderMessagesAction,
  sendReplyAction,
} from "./actions";
import { mergeFirstPage, mergeMessages, type Cursor } from "@/lib/inbox-pagination";

const POLL_MS = 5000;
/** The list changes less often than the open conversation, and every poll is a function call. */
const LIST_POLL_MS = 10_000;

/**
 * Calls `tick` every `ms` while the tab is visible; a hidden tab makes no calls and catches up as soon
 * as it is shown again. The latest `tick` is used without restarting the timer.
 */
function useVisiblePolling(tick: () => void, ms: number) {
  const tickRef = useRef(tick);
  useEffect(() => {
    tickRef.current = tick;
  }, [tick]);
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const startTimer = () => {
      if (id === null) id = setInterval(() => tickRef.current(), ms);
    };
    const stopTimer = () => {
      if (id !== null) clearInterval(id);
      id = null;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stopTimer();
      } else {
        tickRef.current();
        startTimer();
      }
    };
    if (!document.hidden) startTimer();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ms]);
}
const SEARCH_DEBOUNCE_MS = 300;

const listKey = (i: InboxListItem): Cursor => ({ at: i.lastMessageAt, id: i.id });

/** Calls `onVisible` when `target` scrolls into view inside `root` (infinite scroll). */
function useOnVisible(
  root: React.RefObject<HTMLElement | null>,
  target: React.RefObject<HTMLElement | null>,
  /** Observing restarts whenever this changes (e.g. the cursor), so a sentinel still on screen fires again. */
  watch: string | null,
  onVisible: () => void,
) {
  const cb = useRef(onVisible);
  useEffect(() => {
    cb.current = onVisible;
  }, [onVisible]);
  useEffect(() => {
    if (watch === null || !target.current) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && cb.current(), {
      root: root.current,
      rootMargin: "200px",
    });
    io.observe(target.current);
    return () => io.disconnect();
  }, [root, target, watch]);
}
const WINDOW_MS = 24 * 60 * 60 * 1000;

const TAB_LABEL: Record<InboxTab, string> = {
  mine: "Minhas",
  unassigned: "Não atribuídas",
  ai: "Com a IA",
  all: "Todas",
  resolved: "Resolvidas",
};

const STATUS_CHIP: Record<string, { label: string; color: "default" | "primary" | "success" | "warning" }> = {
  pending: { label: "IA atendendo", color: "primary" },
  open: { label: "Humano", color: "warning" },
  closed: { label: "Resolvida", color: "success" },
};

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp_cloud: "WhatsApp",
  telegram: "Telegram",
  web: "Site",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "E-mail",
};

type Member = { id: string; name: string };

function timeLabel(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" });
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";
}

export function InboxView(props: {
  orgSlug: string;
  role: MemberRole;
  currentUserId: string;
  tabs: InboxTab[];
  initialTab: InboxTab;
  initialItems: InboxListItem[];
  initialCursor: Cursor | null;
  initialConversationId: string | null;
  members: Member[];
  /** Payment links from the chat (customer-service companies only). */
  canCharge: boolean;
}) {
  const tx = useTranslations("inbox");
  const { orgSlug, role, currentUserId, tabs, members, canCharge } = props;
  const router = useRouter();
  const isDesktop = useMediaQuery((t) => t.breakpoints.up("md"));
  const [tab, setTab] = useState<InboxTab>(props.initialTab);
  const [items, setItems] = useState(props.initialItems);
  const [cursor, setCursor] = useState<Cursor | null>(props.initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // debounced search sent to the server
  const [selectedId, setSelectedId] = useState<string | null>(props.initialConversationId);
  const listRef = useRef<HTMLUListElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [search]);

  /** Newest page. `reset` (tab/search changed) drops older pages; the poll merges instead. */
  const refreshList = useCallback(
    async (reset = false) => {
      const res = await listConversationsAction(orgSlug, tab, query);
      if (!("items" in res)) return;
      if (reset) {
        setItems(res.items);
        setCursor(res.nextCursor);
        return;
      }
      setItems((cur) => mergeFirstPage(cur, res.items, res.nextCursor !== null, listKey));
      setCursor((cur) => (res.nextCursor === null ? null : cur ?? res.nextCursor));
    },
    [orgSlug, tab, query],
  );

  useEffect(() => {
    const first = setTimeout(() => void refreshList(true), 0);
    return () => clearTimeout(first);
  }, [refreshList]);
  useVisiblePolling(() => void refreshList(), LIST_POLL_MS);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await listConversationsAction(orgSlug, tab, query, cursor);
      if (!("items" in res)) return;
      setItems((cur) => {
        const seen = new Set(cur.map((i) => i.id));
        return [...cur, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, orgSlug, tab, query]);

  useOnVisible(listRef, listEndRef, loadingMore || !cursor ? null : cursor.id, () => void loadMore());

  // Keep tab / open conversation in the URL (shareable, survives refresh) without a navigation.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    if (selectedId) url.searchParams.set("c", selectedId);
    else url.searchParams.delete("c");
    window.history.replaceState(null, "", url);
  }, [tab, selectedId]);

  const memberName = useCallback(
    (id: string | null) => (id ? (id === currentUserId ? tx("you") : members.find((m) => m.id === id)?.name ?? "—") : null),
    [members, currentUserId],
  );

  const showList = isDesktop || !selectedId;
  const showThread = isDesktop || !!selectedId;

  return (
    <Box sx={{ display: "flex", height: "100%", minHeight: 0, bgcolor: "background.default" }}>
      {showList && (
        <Paper
          square
          variant="outlined"
          sx={{ width: { xs: "100%", md: 360 }, flexShrink: 0, display: "flex", flexDirection: "column", borderTop: 0, borderBottom: 0, borderLeft: 0 }}
        >
          <Box sx={{ px: 2, pt: 2, pb: 1 }}>
            <Typography variant="h6">Inbox</Typography>
            <TextField
              size="small"
              fullWidth
              placeholder={tx("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ mt: 1 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={16} />
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Box>
          <Tabs
            value={tab}
            onChange={(_, v: InboxTab) => {
              setTab(v);
              setSelectedId(null);
            }}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ px: 1, minHeight: 40, "& .MuiTab-root": { minHeight: 40, px: 1.5 } }}
          >
            {tabs.map((t) => (
              <Tab key={t} value={t} label={tx(`tab_${t}`)} />
            ))}
          </Tabs>
          <Divider />
          <List ref={listRef} disablePadding sx={{ flex: 1, overflowY: "auto" }}>
            {items.length === 0 && (
              <Typography color="text.secondary" sx={{ p: 3, textAlign: "center", fontSize: 14 }}>
                {query
                  ? tx("noneFound")
                  : tab === "unassigned"
                    ? tx("noneWaiting")
                    : tab === "mine"
                      ? tx("noneMine")
                      : tx("noneHere")}
              </Typography>
            )}
            {items.map((it) => (
              <ListItemButton
                key={it.id}
                selected={it.id === selectedId}
                onClick={() => setSelectedId(it.id)}
                sx={{ alignItems: "flex-start", gap: 1.5, py: 1.5, borderBottom: 1, borderColor: "divider" }}
              >
                <Avatar sx={{ width: 36, height: 36, fontSize: 14, bgcolor: "primary.main" }}>{initials(it.contactName)}</Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                    <Typography noWrap sx={{ fontWeight: 600, flex: 1, fontSize: 14 }}>
                      {it.contactName}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {timeLabel(it.lastMessageAt)}
                    </Typography>
                  </Box>
                  <Typography noWrap variant="body2" color="text.secondary" sx={{ fontWeight: it.previewFromCustomer ? 600 : 400 }}>
                    {it.preview || "—"}
                  </Typography>
                  <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }}>
                    {it.channel && <Chip size="small" variant="outlined" label={it.channel === "web" ? tx("site") : (CHANNEL_LABEL[it.channel] ?? it.channel)} sx={{ height: 20, fontSize: 11 }} />}
                    {tab === "all" && STATUS_CHIP[it.status] && (
                      <Chip size="small" color={STATUS_CHIP[it.status]!.color} label={tx(`status_${it.status}`)} sx={{ height: 20, fontSize: 11 }} />
                    )}
                    {it.assignedTo && tab !== "mine" && (
                      <Chip size="small" label={memberName(it.assignedTo)} sx={{ height: 20, fontSize: 11 }} />
                    )}
                  </Stack>
                </Box>
              </ListItemButton>
            ))}
            {cursor && (
              <Box ref={listEndRef} sx={{ display: "grid", placeItems: "center", py: 2 }}>
                {loadingMore && <CircularProgress size={18} aria-label={tx("loadingMore")} />}
              </Box>
            )}
          </List>
        </Paper>
      )}

      {showThread && (
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          {selectedId ? (
            <ThreadPane
              key={selectedId}
              orgSlug={orgSlug}
              role={role}
              currentUserId={currentUserId}
              conversationId={selectedId}
              members={members}
              canCharge={canCharge}
              memberName={memberName}
              onBack={isDesktop ? undefined : () => setSelectedId(null)}
              onChanged={() => {
                void refreshList();
                router.refresh(); // sidebar badge
              }}
              onGone={() => setSelectedId(null)}
            />
          ) : (
            <Box sx={{ flex: 1, display: "grid", placeItems: "center", color: "text.secondary", p: 4, textAlign: "center" }}>
              <Typography>{tx("selectOne")}</Typography>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

function ThreadPane(props: {
  orgSlug: string;
  role: MemberRole;
  currentUserId: string;
  conversationId: string;
  members: Member[];
  canCharge: boolean;
  memberName: (id: string | null) => string | null;
  onBack?: () => void;
  onChanged: () => void;
  onGone: () => void;
}) {
  const tx = useTranslations("inbox");
  const { orgSlug, role, currentUserId, conversationId, members, canCharge, memberName, onBack, onChanged, onGone } = props;
  const [thread, setThread] = useState<ConversationThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [pending, start] = useTransition();
  const [chargeOpen, setChargeOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const lastMessageId = useRef<string | null>(null);
  const [olderCursor, setOlderCursor] = useState<Cursor | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // Scroll height before prepending older messages, to keep the reader on the same message.
  const prependFrom = useRef<number | null>(null);
  // Parent callbacks change identity every render; keep the latest without restarting the poll.
  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onGoneRef.current = onGone;
  }, [onGone]);

  // "Now" for the WhatsApp 24h window, refreshed on every poll (no Date.now() during render).
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const res = await getThreadAction(orgSlug, conversationId);
    setNow(Date.now());
    if (!("thread" in res)) {
      onGoneRef.current();
      return;
    }
    // The poll brings the latest page: merge it (new messages, status changes) into what is loaded.
    setThread((cur) => (cur ? { ...res.thread, messages: mergeMessages(cur.messages, res.thread.messages) } : res.thread));
    setOlderCursor((cur) => (lastMessageId.current === null ? res.thread.olderCursor : cur));
  }, [orgSlug, conversationId]);

  const loadOlder = useCallback(async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await loadOlderMessagesAction(orgSlug, conversationId, olderCursor);
      if (!("messages" in res)) return;
      prependFrom.current = scrollRef.current?.scrollHeight ?? null;
      setThread((cur) => (cur ? { ...cur, messages: mergeMessages(cur.messages, res.messages) } : cur));
      setOlderCursor(res.olderCursor);
    } finally {
      setLoadingOlder(false);
    }
  }, [olderCursor, loadingOlder, orgSlug, conversationId]);

  useOnVisible(scrollRef, topRef, loadingOlder || !olderCursor ? null : olderCursor.id, () => void loadOlder());

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);
  useVisiblePolling(() => void load(), POLL_MS);

  const newestId = thread?.messages[thread.messages.length - 1]?.id ?? null;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    // Older page prepended: keep the same message under the reader's eyes.
    if (prependFrom.current !== null && el) {
      el.scrollTop += el.scrollHeight - prependFrom.current;
      prependFrom.current = null;
      return;
    }
    // New message at the end: follow it on first load or when the reader is already near the bottom.
    if (newestId && newestId !== lastMessageId.current) {
      const first = lastMessageId.current === null;
      const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
      lastMessageId.current = newestId;
      if (first || nearBottom) bottomRef.current?.scrollIntoView({ block: "end" });
    }
  }, [newestId, thread?.messages.length]);

  if (!thread) {
    return <Box sx={{ p: 4, color: "text.secondary" }}>Carregando…</Box>;
  }

  const mine = thread.assignedTo === currentUserId;
  const windowClosed =
    ["whatsapp_cloud", "instagram", "messenger"].includes(thread.channel ?? "") &&
    (!thread.lastInboundAt || now - new Date(thread.lastInboundAt).getTime() > WINDOW_MS);
  const canReply =
    thread.status !== "closed" && can(role, "inbox.reply") && (can(role, "inbox.reply_any") || mine || thread.assignedTo === null);

  function act(fn: () => Promise<{ error?: string } | { success: true }>, after?: () => void) {
    setError(null);
    start(async () => {
      const res = await fn();
      if ("error" in res && res.error) setError(res.error);
      else {
        after?.();
        await load();
        onChanged();
      }
    });
  }

  const status = STATUS_CHIP[thread.status];

  return (
    <>
      <Paper square variant="outlined" sx={{ px: 2, py: 1.5, borderTop: 0, borderLeft: 0, borderRight: 0 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
          {onBack && (
            <IconButton aria-label={tx("backToList")} onClick={onBack} edge="start">
              <ArrowLeft size={18} />
            </IconButton>
          )}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography noWrap sx={{ fontWeight: 700 }}>
              {thread.contactName}
            </Typography>
            <Typography noWrap variant="body2" color="text.secondary">
              {[CHANNEL_LABEL[thread.channel ?? ""] ?? thread.channel, thread.contactPhone].filter(Boolean).join(" · ")}
              {thread.assignedTo && ` · ${tx("with", { name: memberName(thread.assignedTo) ?? "" })}`}
            </Typography>
          </Box>
          {status && <Chip size="small" color={status.color} label={tx(`status_${thread.status}`)} />}
        </Box>

        <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: "wrap", rowGap: 1 }}>
          {thread.status !== "closed" && !mine && can(role, "inbox.reply") && (can(role, "inbox.reply_any") || thread.assignedTo === null) && (
            <Button size="small" variant="contained" color="secondary" startIcon={<Hand size={14} />} disabled={pending}
              onClick={() => act(() => conversationAction(orgSlug, conversationId, "claim"))}>
              {tx("takeOver")}
            </Button>
          )}
          {can(role, "inbox.assign") && thread.status !== "closed" && (
            <TextField
              select
              size="small"
              label={tx("assignTo")}
              value={thread.assignedTo ?? ""}
              disabled={pending}
              sx={{ minWidth: 180 }}
              onChange={(e) => act(() => assignConversationAction(orgSlug, conversationId, e.target.value || null))}
            >
              <MenuItem value="">{tx("nobody")}</MenuItem>
              {members.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {m.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {thread.status !== "pending" && thread.status !== "closed" && canReply && (
            <Tooltip title={tx("returnHint")}>
              <Button size="small" variant="outlined" startIcon={<Bot size={14} />} disabled={pending}
                onClick={() => act(() => conversationAction(orgSlug, conversationId, "return_to_ai"))}>
                {tx("returnToAi")}
              </Button>
            </Tooltip>
          )}
          {thread.status !== "closed" && canReply && (
            <Button size="small" variant="outlined" color="success" startIcon={<CheckCircle2 size={14} />} disabled={pending}
              onClick={() => act(() => conversationAction(orgSlug, conversationId, "resolve"))}>
              {tx("resolve")}
            </Button>
          )}
          {thread.status !== "closed" && canReply && canCharge && (
            <Button size="small" variant="outlined" startIcon={<Receipt size={14} />} disabled={pending}
              onClick={() => setChargeOpen(true)}>
              Cobrar
            </Button>
          )}
          {thread.status === "closed" && (
            <Button size="small" variant="outlined" startIcon={<RotateCcw size={14} />} disabled={pending}
              onClick={() => act(() => conversationAction(orgSlug, conversationId, "reopen"))}>
              {tx("reopen")}
            </Button>
          )}
        </Stack>
        <ChargeDialog
          orgSlug={orgSlug}
          conversationId={conversationId}
          open={chargeOpen}
          onClose={() => setChargeOpen(false)}
          onSent={onChanged}
        />
      </Paper>

      <Box ref={scrollRef} sx={{ flex: 1, overflowY: "auto", px: { xs: 1.5, sm: 3 }, py: 2 }}>
        <Stack spacing={1}>
          {olderCursor ? (
            <Box ref={topRef} sx={{ display: "grid", placeItems: "center", py: 1 }}>
              {loadingOlder && <CircularProgress size={18} aria-label={tx("loadingOlder")} />}
            </Box>
          ) : (
            thread.messages.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center", py: 1 }}>
                {tx("start")}
              </Typography>
            )
          )}
          {thread.messages.map((m) => (
            <MessageBubble key={m.id} m={m} memberName={memberName} />
          ))}
          <div ref={bottomRef} />
        </Stack>
      </Box>

      <Paper square variant="outlined" sx={{ p: 1.5, borderBottom: 0, borderLeft: 0, borderRight: 0 }}>
        {error && (
          <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
        {mode === "reply" && windowClosed && thread.status !== "closed" && (
          <Alert severity="warning" sx={{ mb: 1 }}>
            {tx("windowClosed", { channel: CHANNEL_LABEL[thread.channel ?? ""] ?? tx("channel") })}
          </Alert>
        )}
        {!canReply && thread.status !== "closed" && (
          <Alert severity="info" sx={{ mb: 1 }}>
            {tx("assignedTo", { name: memberName(thread.assignedTo) ?? "" })}
          </Alert>
        )}
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            const content = text.trim();
            if (!content || pending) return;
            act(() => sendReplyAction({ orgSlug, conversationId, content, internalNote: mode === "note" }), () => setText((cur) => (cur.trim() === content ? "" : cur)));
          }}
          sx={{ display: "flex", gap: 1, alignItems: "flex-end" }}
        >
          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            onChange={(_, v) => v && setMode(v)}
            sx={{ alignSelf: "stretch" }}
          >
            <ToggleButton value="reply" aria-label={tx("reply")}>
              <Tooltip title={tx("reply")}><Send size={14} /></Tooltip>
            </ToggleButton>
            <ToggleButton value="note" aria-label={tx("note")}>
              <Tooltip title={tx("noteHint")}><StickyNote size={14} /></Tooltip>
            </ToggleButton>
          </ToggleButtonGroup>
          <TextField
            fullWidth
            multiline
            maxRows={6}
            size="small"
            placeholder={mode === "note" ? tx("notePlaceholder") : tx("replyPlaceholder")}
            value={text}
            // Stays enabled while an action runs (e.g. tx("takeOver")), so what the person types is not lost.
            disabled={mode === "reply" && (!canReply || windowClosed)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                (e.currentTarget.closest("form") as HTMLFormElement | null)?.requestSubmit();
              }
            }}
            sx={mode === "note" ? { "& .MuiOutlinedInput-root": { bgcolor: "rgba(255, 196, 0, 0.08)" } } : undefined}
          />
          <Button type="submit" variant="contained" disabled={pending || !text.trim() || (mode === "reply" && (!canReply || windowClosed))}>
            {mode === "note" ? "Salvar" : tx("send")}
          </Button>
        </Box>
      </Paper>
    </>
  );
}

function MessageBubble({ m, memberName }: { m: ThreadMessage; memberName: (id: string | null) => string | null }) {
  const tx = useTranslations("inbox");
  const fromCustomer = m.sender === "contact";
  const who = m.isInternalNote
    ? tx("noteFrom", { name: memberName(m.senderUserId) ?? tx("team") })
    : m.sender === "ai"
      ? tx("ai")
      : m.sender === "human"
        ? memberName(m.senderUserId) ?? tx("agent")
        : m.sender === "system"
          ? tx("system")
          : null;

  const bg = m.isInternalNote
    ? "rgba(255, 196, 0, 0.16)"
    : fromCustomer
      ? "background.paper"
      : m.sender === "ai"
        ? "rgba(35, 64, 255, 0.10)"
        : "rgba(11, 110, 79, 0.12)";

  return (
    <Box sx={{ display: "flex", justifyContent: fromCustomer ? "flex-start" : "flex-end" }}>
      <Box
        sx={{
          maxWidth: { xs: "88%", sm: "70%" },
          bgcolor: bg,
          border: 1,
          borderColor: "divider",
          borderRadius: 2,
          px: 1.5,
          py: 1,
        }}
      >
        {who && (
          <Typography variant="caption" sx={{ fontWeight: 700, display: "block", mb: 0.25 }} color="text.secondary">
            {who}
          </Typography>
        )}
        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {m.content}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "right", mt: 0.25 }}>
          {timeLabel(m.createdAt)}
          {/* On a customer message "failed" means the AI could not answer it; on ours, the send failed. */}
          {m.status === "failed" && (fromCustomer ? ` · ${tx("aiFailed")}` : ` · ${tx("notSent")}`)}
        </Typography>
      </Box>
    </Box>
  );
}
