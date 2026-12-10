"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { BookOpen, CalendarDays, ChevronDown, CreditCard, Plus, RefreshCw, UserPlus, Users } from "lucide-react";

type TopicText = { title: string; what: string[]; examples: string[]; setup?: string };

const TOPICS: { id: string; icon: React.ReactNode; needs?: "payments" }[] = [
  { id: "agenda", icon: <CalendarDays size={18} /> },
  { id: "pagamento", icon: <CreditCard size={18} />, needs: "payments" },
  { id: "humano", icon: <Users size={18} /> },
  { id: "lead", icon: <UserPlus size={18} /> },
  { id: "followup", icon: <RefreshCw size={18} /> },
  { id: "conhecimento", icon: <BookOpen size={18} /> },
];

/** "O que a IA sabe fazer": explains each capability with ready-to-use rules the company can insert. */
export function AiCapabilitiesGuide({ paymentsActive, onInsert }: { paymentsActive: boolean; onInsert: (text: string) => void }) {
  const [inserted, setInserted] = useState<Set<string>>(new Set());
  const tr = useTranslations("aiGuide");
  const texts = tr.raw("topics") as Record<string, TopicText>;

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {tr("heading")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {tr("intro")}
      </Typography>
      {TOPICS.map((topic) => ({ ...topic, ...texts[topic.id]! })).map((t) => (
        <Accordion key={t.id} disableGutters variant="outlined" sx={{ "&:not(:last-of-type)": { borderBottom: 0 } }}>
          <AccordionSummary expandIcon={<ChevronDown size={18} />}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
              <Box sx={{ display: "inline-flex", color: "primary.main" }}>{t.icon}</Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {t.title}
              </Typography>
              {t.needs === "payments" && !paymentsActive && <Chip size="small" variant="outlined" label={tr("needsPayments")} />}
            </Stack>
          </AccordionSummary>
          <AccordionDetails>
            <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.5 }}>
              {t.what.map((w) => (
                <Typography key={w} component="li" variant="body2">
                  {w}
                </Typography>
              ))}
            </Stack>
            {t.setup && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                {tr("whereToSetUp", { setup: t.setup })}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5, mb: 0.75 }}>
              {tr("examples")}
            </Typography>
            <Stack spacing={0.75}>
              {t.examples.map((ex) => (
                <Button
                  key={ex}
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<Plus size={14} />}
                  disabled={inserted.has(ex)}
                  onClick={() => {
                    onInsert(ex);
                    setInserted((s) => new Set(s).add(ex));
                  }}
                  sx={{ justifyContent: "flex-start", textAlign: "left", textTransform: "none", fontWeight: 400 }}
                >
                  {inserted.has(ex) ? tr("added", { text: ex }) : ex}
                </Button>
              ))}
            </Stack>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}
