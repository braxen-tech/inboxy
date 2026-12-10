"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { Storefront } from "@/application/services/storefront";
import { CreatorHome } from "@/components/store/site/creator-home";
import { PREVIEW_EDITOR, PREVIEW_FRAME, type EditorMessage, type FrameMessage } from "@/lib/store-preview-protocol";

function post(m: FrameMessage) {
  window.parent?.postMessage(m, window.location.origin);
}

/**
 * Renders the draft the editor sends and turns clicks into editing: a click on a section selects it in the
 * editor; a click on a marked text makes it editable in place (Enter or leaving the field sends it back).
 * Links, buttons and forms do nothing here.
 */
export function PreviewClient() {
  const t = useTranslations("storeSite");
  const [store, setStore] = useState<Storefront | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const editing = useRef<HTMLElement | null>(null);
  const lastSelected = useRef<string | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent<EditorMessage>) => {
      if (e.origin !== window.location.origin || e.data?.source !== PREVIEW_EDITOR || e.data.type !== "render") return;
      // Don't re-render under the cursor while the creator types on the page.
      if (editing.current) return;
      setStore(e.data.store);
      setSelectedId(e.data.selectedId);
    };
    window.addEventListener("message", onMessage);
    post({ source: PREVIEW_FRAME, type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Mark and reveal the selected section.
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-section-id]").forEach((el) => {
      el.dataset.selected = el.dataset.sectionId === selectedId ? "true" : "false";
    });
    if (selectedId && selectedId !== lastSelected.current) {
      document.querySelector(`[data-section-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    lastSelected.current = selectedId;
  }, [selectedId, store]);

  useEffect(() => {
    function finish(el: HTMLElement, commit: boolean) {
      const id = el.dataset.editSection;
      const path = el.dataset.editField;
      el.removeAttribute("contenteditable");
      editing.current = null;
      if (commit && id && path) post({ source: PREVIEW_FRAME, type: "edit", id, path, value: el.innerText });
    }

    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("[contenteditable]")) return;
      // FAQ items open and close normally.
      if (target.closest("summary") && !target.closest("[data-edit-field]")) return;
      e.preventDefault();
      e.stopPropagation();

      const fieldEl = target.closest<HTMLElement>("[data-edit-field]");
      if (fieldEl) {
        fieldEl.setAttribute("contenteditable", "plaintext-only");
        if (fieldEl.contentEditable !== "plaintext-only") fieldEl.setAttribute("contenteditable", "true");
        editing.current = fieldEl;
        fieldEl.focus();
        const range = document.createRange();
        range.selectNodeContents(fieldEl);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        fieldEl.addEventListener("blur", () => finish(fieldEl, true), { once: true });
      }
      const section = target.closest<HTMLElement>("[data-section-id]");
      if (section?.dataset.sectionId) post({ source: PREVIEW_FRAME, type: "select", id: section.dataset.sectionId });
    }

    function onKey(e: KeyboardEvent) {
      const el = editing.current;
      if (!el) return;
      if (e.key === "Enter") {
        e.preventDefault();
        el.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        el.blur();
      }
    }

    function onSubmit(e: Event) {
      e.preventDefault();
    }

    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("submit", onSubmit, true);
    };
  }, []);

  if (!store) {
    return <div style={{ display: "grid", placeItems: "center", minHeight: "100vh", fontFamily: "system-ui", color: "#888" }}>{t("loadingPreview")}</div>;
  }
  return <CreatorHome store={store} edit />;
}
