"use client";
import { useTranslations } from "next-intl";

import { useSyncExternalStore } from "react";
import NextLink from "next/link";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ArrowRight, CircleCheck, Lock } from "lucide-react";
import { onboardingSteps, TESTED_STORAGE_KEY, type OnboardingState } from "@/lib/onboarding";

interface Props {
  orgSlug: string;
  state: Omit<OnboardingState, "hasTested">;
}

function useTested(orgSlug: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      return () => window.removeEventListener("storage", onChange);
    },
    () => window.localStorage.getItem(TESTED_STORAGE_KEY(orgSlug)) === "1",
    () => false,
  );
}

export function OnboardingChecklist({ orgSlug, state }: Props) {
  const t = useTranslations("checklist");
  const hasTested = useTested(orgSlug);
  const steps = onboardingSteps({ ...state, hasTested });
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done && !s.lockedReason);
  const requiredDone = steps.filter((s) => !s.optional).every((s) => s.done);

  return (
    <Stack spacing={3} sx={{ maxWidth: 760 }}>
      <Box>
        <Typography variant="h5">Primeiros passos</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {requiredDone
            ? "Tudo pronto: a IA já está atendendo. Os passos opcionais deixam o atendimento ainda melhor."
            : "Siga os passos na ordem. Em poucos minutos a IA começa a atender seus clientes."}
        </Typography>
      </Box>

      <Box>
        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t("doneCount", { done: doneCount, total: steps.length })}
          </Typography>
        </Stack>
        <LinearProgress variant="determinate" value={(doneCount / steps.length) * 100} sx={{ height: 8, borderRadius: 4 }} />
      </Box>

      <Stack spacing={1.5} component="ol" sx={{ listStyle: "none", p: 0, m: 0 }}>
        {steps.map((step, index) => {
          const isNext = next?.id === step.id;
          const locked = Boolean(step.lockedReason) && !step.done;
          return (
            <Paper
              key={step.id}
              component="li"
              variant="outlined"
              sx={{
                p: { xs: 2, sm: 2.5 },
                display: "flex",
                gap: 2,
                alignItems: "flex-start",
                borderColor: isNext ? "secondary.main" : undefined,
                borderWidth: isNext ? 2 : 1,
                opacity: locked ? 0.6 : 1,
              }}
            >
              <Box
                aria-hidden
                sx={{
                  width: 32,
                  height: 32,
                  flexShrink: 0,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 600,
                  bgcolor: step.done ? "success.main" : isNext ? "secondary.main" : "action.selected",
                  color: step.done || isNext ? "common.white" : "text.secondary",
                }}
              >
                {step.done ? <CircleCheck size={18} /> : locked ? <Lock size={16} /> : index + 1}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography sx={{ fontWeight: 600 }}>{step.title}</Typography>
                  {step.optional && <Chip size="small" label="Opcional" variant="outlined" />}
                  {step.done && <Chip size="small" color="success" label="Concluído" />}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {locked ? step.lockedReason : step.description}
                </Typography>
              </Box>
              {!locked && (
                <Button
                  component={NextLink}
                  href={`/${orgSlug}/${step.href}`}
                  variant={isNext ? "contained" : "text"}
                  color={isNext ? "secondary" : "inherit"}
                  endIcon={<ArrowRight size={16} />}
                  sx={{ flexShrink: 0, alignSelf: "center" }}
                >
                  {step.done ? "Ver" : step.cta}
                </Button>
              )}
            </Paper>
          );
        })}
      </Stack>
    </Stack>
  );
}
