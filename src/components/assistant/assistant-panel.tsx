"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from "ai";
import { ArrowLeft, ArrowUp, Check, History, Loader2, Plus, Sparkles, Square, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import ListItemButton from "@mui/material/ListItemButton";
import Paper from "@mui/material/Paper";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import {
  deleteAssistantThread,
  describeAssistantApprovals,
  listAssistantThreads,
  loadAssistantThread,
} from "@/app/(dashboard)/[orgSlug]/assistant-actions";
import { AssistantMarkdown } from "./assistant-markdown";

/** Opens the assistant from anywhere in the dashboard (top bar button, ⌘K, a page), optionally with a question. */
export const ASSISTANT_OPEN_EVENT = "inboxy:assistant-open";
export function openAssistant(question?: string) {
  window.dispatchEvent(new CustomEvent(ASSISTANT_OPEN_EVENT, { detail: { question } }));
}

/**
 * Fired after the assistant changed data (a confirmed write succeeded), with the tool's name. Screens that keep local
 * state listen to reload it (the page editor reloads its draft); the dashboard also refreshes server components.
 */
export const ASSISTANT_CHANGED_EVENT = "inboxy:assistant-changed";
export type AssistantChangedDetail = { toolName: string };

const PANEL_WIDTH = 420;

type ActionSummary = { title: string; details: string[] };

/** Tool calls that went through a confirmation and ran without error. */
function completedWrites(m: UIMessage): { id: string; name: string }[] {
  return m.parts
    .filter(isToolPart)
    .filter((p) => "approval" in p && p.approval?.approved === true && p.state === "output-available" && !(p.output as { error?: string } | null)?.error)
    .map((p) => ({ id: p.toolCallId, name: p.type === "dynamic-tool" ? (p as { toolName: string }).toolName : p.type.slice(5) }));
}

/** Mutable bits the transport reads when sending (outside render): the server thread and the open screen. */
class ChatSession {
  threadId: string | null = null;
  page = "";
  setThread(id: string | null) {
    this.threadId = id;
  }
  setPage(page: string) {
    this.page = page;
  }
}

type ThreadRow = { id: string; title: string; updatedAt: string };
type Part = UIMessage["parts"][number];
type ToolPart = Extract<Part, { toolCallId: string }>;

function isToolPart(p: Part): p is ToolPart {
  return typeof (p as { toolCallId?: unknown }).toolCallId === "string";
}

function errorText(err: Error | undefined): string | null {
  if (!err) return null;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    /* not JSON */
  }
  return null;
}

/** The panel assistant, docked on the right of every dashboard screen. Mounted once by the dashboard shell. */
export function AssistantPanel({ orgSlug }: { orgSlug: string }) {
  const t = useTranslations("assistant");
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down("md"));
  const pathname = usePathname();
  const router = useRouter();
  // Confirmation summaries by approval id: undefined = loading, null = could not build one.
  const [summaries, setSummaries] = useState<Record<string, ActionSummary | null>>({});
  const handledWrites = useRef(new Set<string>());
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"chat" | "history">("chat");
  const [chatKey, setChatKey] = useState(0);
  const [threads, setThreads] = useState<ThreadRow[] | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [input, setInput] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [, startTransition] = useTransition();
  // Read when a message is sent (not during render): the thread on the server and the screen the person is on.
  const [session] = useState(() => new ChatSession());
  useEffect(() => {
    session.setPage(pathname);
  }, [session, pathname]);
  const pendingQuestion = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `/api/assistant/${orgSlug}`,
        // The server keeps the history: send only the new message (or the answer to a confirmation).
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { message: messages[messages.length - 1], threadId: session.threadId, page: session.page },
        }),
      }),
    [orgSlug, session],
  );

  const refreshThreads = useCallback(() => {
    startTransition(async () => {
      const res = await listAssistantThreads(orgSlug);
      if ("threads" in res) {
        setThreads(res.threads ?? []);
        setUsage(res.usage ?? null);
      }
    });
  }, [orgSlug]);

  const { messages, sendMessage, setMessages, status, stop, error, clearError, addToolApprovalResponse } = useChat({
    id: `assistant-${orgSlug}-${chatKey}`,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: ({ message }) => {
      const meta = message.metadata as { threadId?: string } | undefined;
      if (meta?.threadId) session.setThread(meta.threadId);
      refreshThreads();
      const fresh = completedWrites(message).filter((w) => !handledWrites.current.has(w.id));
      if (fresh.length) {
        for (const w of fresh) {
          handledWrites.current.add(w.id);
          window.dispatchEvent(new CustomEvent<AssistantChangedDetail>(ASSISTANT_CHANGED_EVENT, { detail: { toolName: w.name } }));
        }
        router.refresh();
      }
    },
  });
  const busy = status === "submitted" || status === "streaming";

  // Confirmations waiting: fetch their summaries from the server (built from the stored input that will run).
  const waitingIds = useMemo(
    () =>
      messages
        .flatMap((m) => m.parts)
        .filter(isToolPart)
        .filter((p) => p.state === "approval-requested")
        .map((p) => (p as { approval: { id: string } }).approval.id),
    [messages],
  );
  const missingKey = waitingIds.filter((id) => !(id in summaries)).join(",");
  useEffect(() => {
    if (status !== "ready" || !missingKey || !session.threadId) return;
    const ids = missingKey.split(",");
    const threadId = session.threadId;
    let cancelled = false;
    const load = async (attempt: number): Promise<void> => {
      const res = await describeAssistantApprovals(orgSlug, threadId);
      if (cancelled) return;
      const found = "summaries" in res ? res.summaries : {};
      // The turn is saved as the stream ends: one retry covers a summary asked a moment too early.
      if (ids.some((id) => !found[id]) && attempt === 0) {
        setTimeout(() => void load(1), 1000);
        return;
      }
      setSummaries((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, found[id] ?? null])) }));
    };
    void load(0);
    return () => {
      cancelled = true;
    };
  }, [status, missingKey, orgSlug, session]);

  const ask = useCallback(
    (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      clearError();
      setInput("");
      void sendMessage({ text: q });
    },
    [busy, clearError, sendMessage, setInput],
  );

  // Open from anywhere (top bar, ⌘K, ⌘J); a question passed along is asked in a new chat.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const question = (e as CustomEvent<{ question?: string }>).detail?.question;
      setOpen(true);
      setView("chat");
      if (question) {
        session.setThread(null);
        pendingQuestion.current = question;
        setChatKey((k) => k + 1);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener(ASSISTANT_OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(ASSISTANT_OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [session]);

  // A question from ⌘K waits for the fresh chat to mount.
  useEffect(() => {
    if (pendingQuestion.current && messages.length === 0 && status === "ready") {
      const q = pendingQuestion.current;
      pendingQuestion.current = null;
      ask(q);
    }
  }, [chatKey, messages.length, status, ask]);

  useEffect(() => {
    if (open && threads === null) refreshThreads();
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open, threads, refreshThreads]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  function newChat() {
    if (busy) stop();
    session.setThread(null);
    setLoadError(false);
    setChatKey((k) => k + 1);
    setView("chat");
  }

  function openThread(id: string) {
    if (busy) stop();
    setLoadError(false);
    startTransition(async () => {
      const res = await loadAssistantThread(orgSlug, id);
      if ("error" in res) {
        setLoadError(true);
        return;
      }
      session.setThread(id);
      for (const m of res.messages) for (const w of completedWrites(m)) handledWrites.current.add(w.id);
      setChatKey((k) => k + 1);
      // After the remount of the chat state.
      setTimeout(() => setMessages(res.messages), 0);
      setView("chat");
    });
  }

  function removeThread(id: string) {
    if (!window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      await deleteAssistantThread(orgSlug, id);
      if (session.threadId === id) newChat();
      refreshThreads();
    });
  }

  const toolLabel = (name: string) => (t.has(`tool_${name}`) ? t(`tool_${name}` as "tool_other") : t("tool_other"));
  const shownError = errorText(error) ?? (error ? t("error") : null);

  const header = (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, height: 56, flex: "none", borderBottom: 1, borderColor: "divider" }}>
      {view === "history" ? (
        <IconButton size="small" aria-label={t("back")} onClick={() => setView("chat")}>
          <ArrowLeft size={18} />
        </IconButton>
      ) : (
        <Sparkles size={18} aria-hidden />
      )}
      <Typography sx={{ fontWeight: 600, flex: 1 }} noWrap>
        {view === "history" ? t("history") : t("title")}
      </Typography>
      {view === "chat" && (
        <>
          <Tooltip title={t("history")}>
            <IconButton size="small" aria-label={t("history")} onClick={() => (refreshThreads(), setView("history"))}>
              <History size={18} />
            </IconButton>
          </Tooltip>
          <Tooltip title={t("newChat")}>
            <IconButton size="small" aria-label={t("newChat")} onClick={newChat}>
              <Plus size={18} />
            </IconButton>
          </Tooltip>
        </>
      )}
      <Tooltip title={`${t("close")} (${t("shortcut")})`}>
        <IconButton size="small" aria-label={t("close")} onClick={() => setOpen(false)}>
          <X size={18} />
        </IconButton>
      </Tooltip>
    </Box>
  );

  const history = (
    <Box sx={{ flex: 1, overflowY: "auto", py: 1 }}>
      {threads?.length === 0 && (
        <Typography sx={{ px: 2, py: 2 }} variant="body2" color="text.secondary">
          {t("historyEmpty")}
        </Typography>
      )}
      {threads?.map((th) => (
        <Box key={th.id} sx={{ display: "flex", alignItems: "center", pr: 1 }}>
          <ListItemButton onClick={() => openThread(th.id)} sx={{ flex: 1, minWidth: 0, borderRadius: 1, mx: 1 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                {th.title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {new Date(th.updatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              </Typography>
            </Box>
          </ListItemButton>
          <IconButton size="small" aria-label={t("delete")} onClick={() => removeThread(th.id)}>
            <Trash2 size={16} />
          </IconButton>
        </Box>
      ))}
    </Box>
  );

  const welcome = (
    <Box sx={{ px: 1, py: 2 }}>
      <Typography sx={{ fontWeight: 600, mb: 0.5 }}>{t("welcomeTitle")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("welcomeBody")}
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "flex-start" }}>
        {(["suggestion1", "suggestion2", "suggestion3", "suggestion4"] as const).map((k) => (
          <Chip key={k} label={t(k)} variant="outlined" onClick={() => ask(t(k))} sx={{ height: "auto", py: 0.75, "& .MuiChip-label": { whiteSpace: "normal" } }} />
        ))}
      </Box>
    </Box>
  );

  const renderPart = (m: UIMessage, p: Part, i: number) => {
    if (p.type === "text") {
      if (!p.text.trim()) return null;
      return m.role === "user" ? (
        <Typography key={i} variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
          {p.text}
        </Typography>
      ) : (
        <AssistantMarkdown key={i} text={p.text} onNavigate={mobile ? () => setOpen(false) : undefined} />
      );
    }
    if (!isToolPart(p)) return null;
    const name = p.type === "dynamic-tool" ? (p as { toolName: string }).toolName : p.type.slice(5);
    if (p.state === "approval-requested") {
      const summary = summaries[p.approval.id];
      const loading = summary === undefined;
      return (
        <Paper key={i} variant="outlined" sx={{ p: 1.5, my: 1, borderColor: "primary.main" }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
            {t("confirmTitle")}
          </Typography>
          {loading ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.secondary", mb: 1.5 }}>
              <Loader2 size={14} className="animate-spin" />
              <Typography variant="body2">{t("confirmLoading")}</Typography>
            </Box>
          ) : (
            <Box sx={{ mb: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {summary?.title ?? toolLabel(name).replace(/^./, (c) => c.toUpperCase())}
              </Typography>
              {summary?.details.length ? (
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {summary.details.map((d, j) => (
                    <Typography key={j} component="li" variant="body2" sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {d}
                    </Typography>
                  ))}
                </Box>
              ) : null}
            </Box>
          )}
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button size="small" variant="contained" disabled={loading} onClick={() => addToolApprovalResponse({ id: p.approval.id, approved: true })}>
              {t("confirm")}
            </Button>
            <Button size="small" onClick={() => addToolApprovalResponse({ id: p.approval.id, approved: false })}>
              {t("cancel")}
            </Button>
          </Box>
        </Paper>
      );
    }
    const failed = p.state === "output-error" || (p.state === "output-available" && !!(p.output as { error?: string } | null)?.error);
    const running = p.state === "input-streaming" || p.state === "input-available" || p.state === "approval-responded";
    const write = "approval" in p && !!p.approval;
    const label =
      p.state === "output-denied"
        ? t("cancelled")
        : running
          ? t(write ? "actionRunning" : "toolRunning", { name: toolLabel(name) })
          : failed
            ? t(write ? "actionError" : "toolError", { name: toolLabel(name) })
            : t(write ? "actionDone" : "toolDone", { name: toolLabel(name) });
    return (
      <Box key={i} sx={{ display: "flex", alignItems: "center", gap: 0.75, color: "text.secondary", fontSize: 12, my: 0.5 }}>
        {running ? <Loader2 size={12} className="animate-spin" /> : failed || p.state === "output-denied" ? <X size={12} /> : <Check size={12} />}
        <span>{label}</span>
      </Box>
    );
  };

  const chat = (
    <>
      <Box sx={{ flex: 1, overflowY: "auto", px: 2, py: 1.5 }} aria-live="polite">
        {loadError && (
          <Typography variant="body2" color="error" sx={{ mb: 1 }}>
            {t("loadError")}
          </Typography>
        )}
        {messages.length === 0 && welcome}
        {messages.map((m) => (
          <Box key={m.id} sx={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", my: 1 }}>
            <Box
              sx={
                m.role === "user"
                  ? { maxWidth: "85%", px: 1.5, py: 1, borderRadius: 2, bgcolor: "primary.main", color: "primary.contrastText" }
                  : { maxWidth: "100%", width: "100%" }
              }
            >
              {m.parts.map((p, i) => renderPart(m, p, i))}
            </Box>
          </Box>
        ))}
        {status === "submitted" && (
          <Typography variant="caption" color="text.secondary">
            {t("thinking")}
          </Typography>
        )}
        {shownError && (
          <Typography variant="body2" color="error" sx={{ my: 1 }}>
            {shownError}
          </Typography>
        )}
        <div ref={endRef} />
      </Box>
      <Box sx={{ flex: "none", borderTop: 1, borderColor: "divider", p: 1.5 }}>
        <Box sx={{ display: "flex", alignItems: "flex-end", gap: 1, border: 1, borderColor: "divider", borderRadius: 2, px: 1.5, py: 0.75, bgcolor: "background.paper" }}>
          <InputBase
            inputRef={inputRef}
            multiline
            maxRows={6}
            fullWidth
            placeholder={t("placeholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(input);
              }
            }}
            inputProps={{ "aria-label": t("placeholder"), maxLength: 4000 }}
            sx={{ fontSize: 14 }}
          />
          {busy ? (
            <IconButton size="small" aria-label={t("stop")} onClick={() => stop()}>
              <Square size={16} />
            </IconButton>
          ) : (
            <IconButton size="small" color="primary" aria-label={t("send")} disabled={!input.trim()} onClick={() => ask(input)}>
              <ArrowUp size={18} />
            </IconButton>
          )}
        </Box>
        {usage && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75, textAlign: "right" }}>
            {t("usage", { used: usage.used, quota: usage.quota })}
          </Typography>
        )}
      </Box>
    </>
  );

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={() => setOpen(false)}
      variant={mobile ? "temporary" : "persistent"}
      ModalProps={{ keepMounted: true }}
      sx={{ "& .MuiDrawer-paper": { width: mobile ? "100%" : PANEL_WIDTH, boxSizing: "border-box", display: "flex", flexDirection: "column" } }}
    >
      {header}
      {view === "history" ? history : chat}
    </Drawer>
  );
}

/** Top bar button. */
export function AssistantButton() {
  const t = useTranslations("assistant");
  return (
    <Tooltip title={`${t("open")} (${t("shortcut")})`}>
      <IconButton aria-label={t("open")} onClick={() => openAssistant()}>
        <Sparkles size={20} />
      </IconButton>
    </Tooltip>
  );
}
