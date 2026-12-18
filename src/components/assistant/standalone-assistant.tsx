"use client";

import { MuiProvider } from "@/components/mui-provider";
import { AssistantPanel } from "./assistant-panel";

/** The panel assistant on full-screen pages outside the dashboard frame (the page editor), which don't load MUI. */
export function StandaloneAssistant({ orgSlug }: { orgSlug: string }) {
  return (
    <MuiProvider baseline={false}>
      <AssistantPanel orgSlug={orgSlug} />
    </MuiProvider>
  );
}
