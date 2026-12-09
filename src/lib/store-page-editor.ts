import { INLINE_FIELD_MAX, newId, newSection, type SectionType, type StorePage, type StorePageSection } from "@/lib/store-page";
import type { StoreTheme } from "@/lib/store-theme";

/** Edits the page editor can make, as a pure reducer with undo/redo history. */

export type PageAction =
  | { type: "replace"; page: StorePage }
  | { type: "add"; sectionType: SectionType; index: number; section?: StorePageSection }
  | { type: "remove"; id: string }
  | { type: "duplicate"; id: string }
  | { type: "move"; from: number; to: number }
  | { type: "toggleHidden"; id: string }
  | { type: "updateSection"; id: string; patch: Partial<Pick<StorePageSection, "variant">> & { props?: Record<string, unknown> } }
  | { type: "setField"; id: string; path: string; value: string }
  | { type: "setTheme"; theme: StoreTheme }
  | { type: "setProfile"; profile: Partial<StorePage["profile"]> }
  | { type: "setGuarantee"; text: string }
  | { type: "setAssistant"; assistant: Partial<StorePage["assistant"]> };

export function applyPageAction(page: StorePage, action: PageAction): StorePage {
  switch (action.type) {
    case "replace":
      return action.page;
    case "add": {
      const sections = [...page.sections];
      sections.splice(Math.max(0, Math.min(action.index, sections.length)), 0, action.section ?? newSection(action.sectionType));
      return { ...page, sections };
    }
    case "remove":
      return { ...page, sections: page.sections.filter((s) => s.id !== action.id) };
    case "duplicate": {
      const i = page.sections.findIndex((s) => s.id === action.id);
      if (i < 0) return page;
      const copy = { ...structuredClone(page.sections[i]), id: newId() } as StorePageSection;
      const sections = [...page.sections];
      sections.splice(i + 1, 0, copy);
      return { ...page, sections };
    }
    case "move": {
      const { from, to } = action;
      if (from === to || from < 0 || to < 0 || from >= page.sections.length || to >= page.sections.length) return page;
      const sections = [...page.sections];
      const [moved] = sections.splice(from, 1);
      sections.splice(to, 0, moved);
      return { ...page, sections };
    }
    case "toggleHidden":
      return { ...page, sections: page.sections.map((s) => (s.id === action.id ? { ...s, hidden: !s.hidden } : s)) };
    case "updateSection":
      return {
        ...page,
        sections: page.sections.map((s) =>
          s.id === action.id
            ? ({
                ...s,
                ...(action.patch.variant ? { variant: action.patch.variant } : {}),
                ...(action.patch.props ? { props: { ...s.props, ...action.patch.props } } : {}),
              } as StorePageSection)
            : s,
        ),
      };
    case "setField":
      return {
        ...page,
        sections: page.sections.map((s) => (s.id === action.id ? setPropPath(s, action.path, action.value) : s)),
      };
    case "setTheme":
      return { ...page, theme: action.theme };
    case "setProfile":
      return { ...page, profile: { ...page.profile, ...action.profile } };
    case "setGuarantee":
      return { ...page, salesPage: { ...page.salesPage, guarantee: action.text } };
    case "setAssistant":
      return { ...page, assistant: { ...page.assistant, ...action.assistant } };
  }
}

/** Text edited on the preview: plain text, single line, cut to the field's limit. */
export function cleanInlineText(path: string, value: string): string {
  const key = path.split(".").at(-1) ?? path;
  const max = INLINE_FIELD_MAX[key] ?? 160;
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Sets props.<path> ("headline", "items.2.question") on a copy of the section; unknown paths change nothing. */
export function setPropPath(section: StorePageSection, path: string, value: string): StorePageSection {
  const parts = path.split(".");
  const props = structuredClone(section.props) as Record<string, unknown>;
  let node: unknown = props;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = Array.isArray(node) ? node[Number(key)] : (node as Record<string, unknown> | undefined)?.[key];
    if (next === undefined || next === null || typeof next !== "object") return section;
    node = next;
  }
  const last = parts.at(-1)!;
  if (Array.isArray(node) || typeof (node as Record<string, unknown>)[last] !== "string") return section;
  (node as Record<string, unknown>)[last] = cleanInlineText(path, value);
  return { ...section, props } as StorePageSection;
}

export interface EditorHistory {
  past: StorePage[];
  present: StorePage;
  future: StorePage[];
  /** Typing in the same field keeps one undo step (see coalesceKey). */
  lastKey?: string;
}

/** Consecutive edits of the same text field become one undo step. */
function coalesceKey(action: PageAction): string | undefined {
  switch (action.type) {
    case "updateSection":
      return action.patch.props ? `section:${action.id}:${Object.keys(action.patch.props).sort().join(",")}` : undefined;
    case "setField":
      return `field:${action.id}:${action.path}`;
    case "setProfile":
      return `profile:${Object.keys(action.profile).sort().join(",")}`;
    case "setGuarantee":
      return "guarantee";
    case "setAssistant":
      return `assistant:${Object.keys(action.assistant).sort().join(",")}`;
    default:
      return undefined;
  }
}

export type HistoryAction = PageAction | { type: "undo" } | { type: "redo" };

const LIMIT = 80;

export function historyReducer(state: EditorHistory, action: HistoryAction): EditorHistory {
  if (action.type === "undo") {
    const prev = state.past.at(-1);
    return prev ? { past: state.past.slice(0, -1), present: prev, future: [state.present, ...state.future] } : state;
  }
  if (action.type === "redo") {
    const [next, ...rest] = state.future;
    return next ? { past: [...state.past, state.present], present: next, future: rest } : state;
  }
  const present = applyPageAction(state.present, action);
  if (present === state.present) return state;
  if (action.type === "replace") return { past: [], present, future: [] };
  const key = coalesceKey(action);
  if (key && key === state.lastKey) return { ...state, present, future: [] };
  return { past: [...state.past, state.present].slice(-LIMIT), present, future: [], lastKey: key };
}
