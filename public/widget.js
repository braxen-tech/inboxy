/* Inboxy website chat. Usage:
 *   <script src="https://inboxy.braxentech.com/widget.js" data-key="pk_..." async></script>
 * Draws a chat button; the conversation runs in an isolated iframe served by Inboxy.
 * Optional API: window.Inboxy.open() / .close() / .toggle() / .isOpen() / .wasOpened()
 */
(function () {
  if (window.Inboxy && window.Inboxy.__loaded) return;
  var script = document.currentScript || document.querySelector('script[src*="/widget.js"][data-key]');
  if (!script) return;
  var key = script.getAttribute("data-key");
  if (!key) return;
  var base = new URL(script.src).origin;

  function ready(fn) { if (document.body) fn(); else document.addEventListener("DOMContentLoaded", fn); }

  fetch(base + "/api/widget/config?key=" + encodeURIComponent(key))
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) { if (cfg) ready(function () { mount(cfg); }); })
    .catch(function () {});

  function mount(cfg) {
    var side = cfg.position === "left" ? "left" : "right";
    var color = /^#[0-9a-f]{6}$/i.test(cfg.primaryColor) ? cfg.primaryColor : "#2B3BFF";
    var root = document.createElement("div");
    root.id = "inboxy-chat";
    var shadow = root.attachShadow ? root.attachShadow({ mode: "open" }) : root;
    shadow.innerHTML =
      "<style>" +
      ".btn{position:fixed;bottom:20px;" + side + ":20px;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;" +
      "background:" + color + ";color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.22);display:grid;place-items:center;z-index:2147483646;transition:transform .15s}" +
      ".btn:hover{transform:scale(1.06)}" +
      ".frame{position:fixed;bottom:92px;" + side + ":20px;width:380px;height:600px;max-height:calc(100vh - 112px);border:0;border-radius:16px;" +
      "box-shadow:0 12px 48px rgba(0,0,0,.25);background:#fff;z-index:2147483647;display:none}" +
      ".frame.open{display:block}" +
      "@media (max-width:480px){.frame{inset:0;width:100%;height:100%;max-height:none;border-radius:0}.frame.open~.btn{display:none}}" +
      "</style>";

    var frame = document.createElement("iframe");
    frame.className = "frame";
    frame.title = cfg.title || "Chat";
    frame.setAttribute("allow", "clipboard-write");
    var src = base + "/widget/frame?key=" + encodeURIComponent(key) + "&page=" + encodeURIComponent(location.href.slice(0, 900));

    var btn = document.createElement("button");
    btn.className = "btn";
    btn.type = "button";
    btn.setAttribute("aria-label", /^pt/i.test(navigator.language || "pt") ? "Abrir chat" : "Open chat");
    btn.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

    var isOpen = false;
    var wasOpened = false;
    function setOpen(v) {
      isOpen = v;
      if (v) wasOpened = true;
      if (v && !frame.src) frame.src = src;
      frame.classList.toggle("open", v);
      var en = !/^pt/i.test(navigator.language || "pt");
      btn.setAttribute("aria-label", v ? (en ? "Close chat" : "Fechar chat") : (en ? "Open chat" : "Abrir chat"));
      if (frame.contentWindow) frame.contentWindow.postMessage({ inboxy: "visibility", open: v }, base);
    }
    btn.onclick = function () { setOpen(!isOpen); };
    window.addEventListener("message", function (e) {
      if (e.origin === base && e.data && e.data.inboxy === "close") setOpen(false);
    });

    shadow.appendChild(frame);
    shadow.appendChild(btn);
    document.body.appendChild(root);

    window.Inboxy = {
      __loaded: true,
      open: function () { setOpen(true); },
      close: function () { setOpen(false); },
      toggle: function () { setOpen(!isOpen); },
      isOpen: function () { return isOpen; },
      wasOpened: function () { return wasOpened; },
    };
  }

  window.Inboxy = window.Inboxy || { __loaded: true };
})();
