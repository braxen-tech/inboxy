import type { Storefront } from "@/application/services/storefront";

/** Messages between the page editor and its preview iframe (same origin, checked on both sides). */

export const PREVIEW_EDITOR = "inboxy-editor";
export const PREVIEW_FRAME = "inboxy-preview";

export type EditorMessage = { source: typeof PREVIEW_EDITOR; type: "render"; store: Storefront; selectedId: string | null };

export type FrameMessage =
  | { source: typeof PREVIEW_FRAME; type: "ready" }
  | { source: typeof PREVIEW_FRAME; type: "select"; id: string }
  | { source: typeof PREVIEW_FRAME; type: "edit"; id: string; path: string; value: string };
