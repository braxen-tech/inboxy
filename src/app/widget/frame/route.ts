import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { frameAncestors, getWebConnectionByKey, publicWidgetConfig } from "@/application/services/web-chat";
import { getAppUrl } from "@/lib/app-url";
import { getTranslations } from "next-intl/server";
import { pickLocale } from "@/i18n/pick-locale";

const WIDGET_KEYS = ["replies", "close", "placeholder", "message", "send", "madeWith", "pay", "typing", "talkingTo", "demoVisitor", "demoAi", "tooMany", "unavailable", "tooFast", "sendFailed", "offline", "unavailableShort", "defaultTitle", "lang"] as const;
type WidgetText = Record<(typeof WIDGET_KEYS)[number], string>;

/**
 * The chat window shown inside the business's site (an iframe opened by /widget.js).
 * Self-contained HTML + vanilla JS so the site's CSS can't break it, and `frame-ancestors`
 * restricts which sites may embed it.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const preview = url.searchParams.get("preview") === "1";
  const pageUrl = (url.searchParams.get("page") ?? "").slice(0, 1000);
  const locale = pickLocale(null, request.headers.get("accept-language"));
  const t = await getTranslations({ locale, namespace: "widget" });
  const tx = Object.fromEntries(WIDGET_KEYS.map((k) => [k, t(k)])) as WidgetText;

  const db = getAdminClient();
  const conn = await getWebConnectionByKey(db, key);
  if (!conn) {
    return new Response(tx.unavailableShort, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const { data: org } = await db.from("organizations").select("name").eq("id", conn.organization_id).maybeSingle();
  const cfg = publicWidgetConfig(conn.config, (org?.name as string | undefined) ?? tx.defaultTitle);
  const appOrigin = new URL(getAppUrl()).origin;

  const boot = JSON.stringify({ key, preview, pageUrl, ...cfg, tx }).replace(/</g, "\\u003c");

  return new Response(renderHtml(cfg.title, cfg.primaryColor, boot, tx), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `frame-ancestors ${frameAncestors(conn.config, appOrigin)}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function renderHtml(title: string, color: string, boot: string, tx: WidgetText): string {
  return `<!doctype html>
<html lang="${tx.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { --brand: ${color}; --bg: #ffffff; --ink: #14161a; --muted: #6b7079; --line: #e7e8ec; --bubble: #f2f3f6; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15171c; --ink: #f2f3f5; --muted: #9a9fa8; --line: #2a2d34; --bubble: #23262d; } }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: var(--bg); color: var(--ink);
    font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .app { display: flex; flex-direction: column; height: 100%; }
  header { display: flex; align-items: center; gap: 10px; padding: 14px 16px; background: var(--brand); color: #fff; }
  header .t { flex: 1; min-width: 0; }
  header .n { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  header .s { font-size: 12px; opacity: .85; }
  header button { background: transparent; border: 0; color: #fff; font-size: 22px; line-height: 1; cursor: pointer; padding: 4px 6px; border-radius: 8px; }
  header button:hover { background: rgba(255,255,255,.15); }
  main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
    padding: 16px; display: flex; flex-direction: column; gap: 8px; }
  main > * { flex-shrink: 0; }
  .m { max-width: 82%; padding: 9px 12px; border-radius: 16px; white-space: pre-wrap; word-wrap: break-word; }
  .m.in { align-self: flex-start; background: var(--bubble); border-bottom-left-radius: 4px; }
  .m.out { align-self: flex-end; background: var(--brand); color: #fff; border-bottom-right-radius: 4px; }
  .m.sys { align-self: center; background: transparent; color: var(--muted); font-size: 13px; text-align: center; }
  .m a { color: inherit; }
  .pay { display: inline-block; margin-top: 8px; padding: 8px 14px; border-radius: 999px; background: var(--brand); color: #fff !important;
    text-decoration: none; font-weight: 600; }
  .m.out .pay { background: #fff; color: var(--brand) !important; }
  .who { align-self: center; font-size: 12px; color: var(--muted); }
  .typing { align-self: flex-start; color: var(--muted); font-size: 13px; padding: 4px 2px; }
  form { display: flex; gap: 8px; padding: 10px; border-top: 1px solid var(--line); }
  textarea { flex: 1; resize: none; border: 1px solid var(--line); border-radius: 14px; padding: 10px 12px; font: inherit;
    background: var(--bg); color: var(--ink); max-height: 120px; outline: none; }
  textarea:focus { border-color: var(--brand); }
  form button { border: 0; border-radius: 14px; background: var(--brand); color: #fff; font-weight: 600; padding: 0 16px; cursor: pointer; }
  form button:disabled { opacity: .5; cursor: default; }
  .err { color: #c62828; font-size: 13px; padding: 0 16px 8px; }
  footer { text-align: center; font-size: 11px; color: var(--muted); padding: 0 0 8px; }
  footer a { color: inherit; }
</style>
</head>
<body>
<div class="app">
  <header>
    <div class="t"><div class="n" id="title"></div><div class="s" id="sub">${escapeHtml(tx.replies)}</div></div>
    <button type="button" id="close" aria-label="${escapeHtml(tx.close)}">&times;</button>
  </header>
  <main id="list" aria-live="polite"></main>
  <div class="err" id="err" hidden></div>
  <form id="form">
    <textarea id="text" rows="1" maxlength="2000" placeholder="${escapeHtml(tx.placeholder)}" aria-label="${escapeHtml(tx.message)}"></textarea>
    <button type="submit" id="send">${escapeHtml(tx.send)}</button>
  </form>
  <footer>${escapeHtml(tx.madeWith)} <a href="https://inboxy.braxentech.com" target="_blank" rel="noopener">Inboxy</a></footer>
</div>
<script>
(function () {
  var B = ${boot};
  var list = document.getElementById("list"), form = document.getElementById("form"), input = document.getElementById("text");
  var sendBtn = document.getElementById("send"), errBox = document.getElementById("err"), sub = document.getElementById("sub");
  document.getElementById("title").textContent = B.title;
  document.getElementById("close").onclick = function () { parent.postMessage({ inboxy: "close" }, "*"); };

  var STORE = "inboxy-chat:" + B.key, session = null, seen = {}, lastAt = null, timer = null, open = true;
  var typingEl = null, whoEl = null;

  function load() { try { return JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) { return null; } }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} }
  function showError(t) { errBox.textContent = t; errBox.hidden = !t; }

  function esc(s) { return s.replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var PAY = /(asaas\\.com|pagar\\.me|stripe\\.com|abacatepay|mercadopago)/i;
  function render(text) {
    var html = esc(text).replace(/\\*\\*(.+?)\\*\\*/g, "<b>$1</b>");
    return html.replace(/https:\\/\\/[^\\s<]+/g, function (u) {
      var clean = u.replace(/[).,;!?]+$/, ""), tail = u.slice(clean.length);
      if (PAY.test(clean)) return '<br><a class="pay" href="' + clean + '" target="_blank" rel="noopener">' + esc(B.tx.pay) + '</a>' + tail;
      return '<a href="' + clean + '" target="_blank" rel="noopener">' + clean + "</a>" + tail;
    });
  }
  // Only follow new messages when the visitor is already at the bottom: reading older ones must not jump.
  function nearBottom() { return list.scrollHeight - list.scrollTop - list.clientHeight < 80; }
  function toBottom() { list.scrollTop = list.scrollHeight; }
  function add(from, text, id) {
    if (id) { if (seen[id]) return; seen[id] = 1; }
    var stick = nearBottom() || from === "visitor";
    var el = document.createElement("div");
    el.className = "m " + (from === "visitor" ? "out" : from === "system" ? "sys" : "in");
    el.innerHTML = render(text);
    list.insertBefore(el, typingEl);
    if (stick) toBottom();
  }
  function setTyping(on) {
    if (on === !!typingEl) return;
    var stick = nearBottom();
    if (on) { typingEl = document.createElement("div"); typingEl.className = "typing"; typingEl.textContent = B.tx.typing; list.appendChild(typingEl); }
    else { typingEl.remove(); typingEl = null; }
    if (stick) toBottom();
  }
  function setAgent(name) { sub.textContent = name ? B.tx.talkingTo + name : B.tx.replies; }

  add("ai", B.welcomeMessage);
  if (B.preview) {
    add("visitor", B.tx.demoVisitor);
    add("ai", B.tx.demoAi);
    input.disabled = true; sendBtn.disabled = true;
    return;
  }

  function api(method, path, body) {
    var headers = { "Content-Type": "application/json" };
    if (session) headers.Authorization = "Bearer " + session.token;
    return fetch(path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; });
    });
  }

  function start() {
    var saved = load();
    return api("POST", "/api/widget/session", {
      key: B.key, sessionId: (saved && saved.sessionId) || undefined, token: (saved && saved.token) || undefined, pageUrl: B.pageUrl || undefined
    }).then(function (r) {
      if (!r.sessionId) { showError(r.status === 429 ? B.tx.tooMany : B.tx.unavailable); return; }
      session = { sessionId: r.sessionId, token: r.token }; save(session); poll();
    });
  }

  function poll() {
    if (!session) return;
    clearTimeout(timer);
    var q = "/api/widget/messages?sessionId=" + encodeURIComponent(session.sessionId) + (lastAt ? "&after=" + encodeURIComponent(lastAt) : "");
    api("GET", q).then(function (r) {
      if (r.status === 401) { session = null; save(null); return start(); }
      (r.messages || []).forEach(function (m) { add(m.from, m.text, m.id); lastAt = m.at; });
      setTyping(!!r.typing); setAgent(r.agentName);
    }).catch(function () {}).then(function () {
      // Every poll is a function call: fast only while the chat is open, slow when closed, none in a hidden tab.
      if (!document.hidden) timer = setTimeout(poll, open ? 2000 : 60000);
    });
  }

  window.addEventListener("message", function (e) {
    if (e.data && e.data.inboxy === "visibility") { open = !!e.data.open; if (open) { poll(); input.focus(); } }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) clearTimeout(timer); else poll();
  });

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || !session) return;
    var clientId = uuid();
    sendBtn.disabled = true; showError("");
    api("POST", "/api/widget/messages", { sessionId: session.sessionId, clientId: clientId, text: text }).then(function (r) {
      if (r.ok) { input.value = ""; input.style.height = ""; setTyping(true); toBottom(); poll(); }
      else showError(r.status === 429 ? B.tx.tooFast : B.tx.sendFailed);
    }).catch(function () { showError(B.tx.offline); }).then(function () { sendBtn.disabled = false; input.focus(); });
  });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  input.addEventListener("input", function () { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; });

  start();
})();
</script>
</body>
</html>`;
}
