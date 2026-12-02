"use client";

import { useState } from "react";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";

export const AGENT_TABS = ["comportamento", "conhecimento", "testar"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];

const LABELS: Record<AgentTab, string> = {
  comportamento: "Comportamento",
  conhecimento: "Conhecimento",
  testar: "Testar",
};

interface Props {
  initialTab: AgentTab;
  panels: Record<AgentTab, React.ReactNode>;
}

/** Tabs keep every panel mounted (unsaved edits survive switching) and mirror the tab in the URL. */
export function AgentTabs({ initialTab, panels }: Props) {
  const [tab, setTab] = useState<AgentTab>(initialTab);

  function select(next: AgentTab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

  return (
    <Box>
      <Tabs
        value={tab}
        onChange={(_, v: AgentTab) => select(v)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ borderBottom: 1, borderColor: "divider", mb: 3 }}
      >
        {AGENT_TABS.map((t) => (
          <Tab key={t} value={t} label={LABELS[t]} id={`agent-tab-${t}`} aria-controls={`agent-panel-${t}`} />
        ))}
      </Tabs>
      {AGENT_TABS.map((t) => (
        <Box key={t} role="tabpanel" id={`agent-panel-${t}`} aria-labelledby={`agent-tab-${t}`} hidden={tab !== t}>
          {panels[t]}
        </Box>
      ))}
    </Box>
  );
}
