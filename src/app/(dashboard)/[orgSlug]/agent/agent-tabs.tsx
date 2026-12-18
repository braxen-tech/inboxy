"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";

import { AGENT_OPEN_TEST_EVENT, AGENT_TABS, type AgentTab } from "./agent-tab-ids";

interface Props {
  initialTab: AgentTab;
  panels: Record<AgentTab, React.ReactNode>;
}

/**
 * Large screens: instructions and the test chat side by side (edit and try at once), no tabs.
 * Smaller screens: two tabs. Every panel stays mounted, so edits and the chat survive switching.
 */
export function AgentTabs({ initialTab, panels }: Props) {
  const tr = useTranslations("agentTabs");
  const [tab, setTab] = useState<AgentTab>(initialTab);

  function select(next: AgentTab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    const open = () => {
      select("testar");
      const panel = document.getElementById("agent-panel-testar");
      panel?.scrollIntoView({ behavior: "smooth", block: "start" });
      panel?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
    };
    window.addEventListener(AGENT_OPEN_TEST_EVENT, open);
    return () => window.removeEventListener(AGENT_OPEN_TEST_EVENT, open);
  }, []);

  return (
    <Box>
      <Tabs
        value={tab}
        onChange={(_, v: AgentTab) => select(v)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ borderBottom: 1, borderColor: "divider", mb: 3, display: { lg: "none" } }}
      >
        {AGENT_TABS.map((t) => (
          <Tab key={t} value={t} label={tr(`tab_${t}`)} id={`agent-tab-${t}`} aria-controls={`agent-panel-${t}`} />
        ))}
      </Tabs>
      <Box
        sx={{
          display: { lg: "grid" },
          gridTemplateColumns: { lg: "minmax(0, 1fr) minmax(340px, 420px)" },
          gap: 3,
          alignItems: "start",
        }}
      >
        {AGENT_TABS.map((t) => (
          <Box
            key={t}
            role="tabpanel"
            id={`agent-panel-${t}`}
            aria-labelledby={`agent-tab-${t}`}
            sx={{
              display: { xs: tab === t ? "block" : "none", lg: "block" },
              minWidth: 0,
              ...(t === "testar" ? { position: { lg: "sticky" }, top: { lg: 24 }, scrollMarginTop: 24 } : {}),
            }}
          >
            {panels[t]}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
