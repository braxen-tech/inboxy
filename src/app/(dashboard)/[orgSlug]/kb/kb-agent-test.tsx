"use client";

import { useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { KbAgentTestOutput } from "@/application/services/test-kb-agent";
import { testKbAgent } from "./actions";
import { TESTED_STORAGE_KEY } from "@/lib/onboarding";

interface Props {
  orgSlug: string;
  hasReadyDocuments: boolean;
  hasManualKb: boolean;
}

function ChunkList({
  title,
  chunks,
}: {
  title: string;
  chunks: KbAgentTestOutput["directChunks"];
}) {
  if (chunks.length === 0) {
    return (
      <Box>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontStyle: "italic" }}>
          Nenhum trecho encontrado.
        </Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={1}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      {chunks.map((chunk, index) => (
        <Paper key={`${chunk.documentTitle}-${index}`} variant="outlined" sx={{ p: 1.5, bgcolor: "background.default" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
            <Typography noWrap variant="caption" sx={{ fontWeight: 600 }}>
              {chunk.documentTitle}
            </Typography>
            <Chip size="small" variant="outlined" label={chunk.score.toFixed(2)} sx={{ height: 18, fontSize: 10 }} />
          </Box>
          <Typography
            variant="caption"
            sx={{ whiteSpace: "pre-wrap", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}
          >
            {chunk.content}
          </Typography>
        </Paper>
      ))}
    </Stack>
  );
}

export function KbAgentTest({ orgSlug, hasReadyDocuments, hasManualKb }: Props) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<KbAgentTestOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canTest = hasReadyDocuments || hasManualKb;

  function handleSubmit() {
    setError(null);
    setResult(null);

    startTransition(async () => {
      const outcome = await testKbAgent(orgSlug, question);
      if (outcome.error) {
        setError(outcome.error);
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.captureException(new Error(outcome.error), { org_slug: orgSlug });
        }
        return;
      }

      if (outcome.result) {
        setResult(outcome.result);
        // "Primeiros passos" reads this to tick the "Teste as respostas" step.
        window.localStorage.setItem(TESTED_STORAGE_KEY(orgSlug), "1");
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          posthog.capture("kb_agent_test_completed", {
            org_slug: orgSlug,
            used_lookup_knowledge: outcome.result.usedLookupKnowledge,
          });
        }
      }
    });
  }

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">Testar agente</Typography>
        <Typography variant="body2" color="text.secondary">
          Simule uma pergunta de cliente e veja a resposta da IA, incluindo se ela consultou os documentos indexados.
          Não passa pelo WhatsApp e não consome cota de mensagens.
        </Typography>
      </Box>

      {!canTest && (
        <Alert severity="info">Adicione texto manual ou envie documentos indexados para habilitar o teste.</Alert>
      )}

      <TextField
        multiline
        minRows={3}
        fullWidth
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        disabled={!canTest || isPending}
        placeholder="Ex.: Qual o horário de funcionamento da clínica?"
        slotProps={{ input: { sx: { bgcolor: "background.paper" } } }}
      />

      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        <Button variant="contained" onClick={handleSubmit} disabled={!canTest || isPending || !question.trim()}>
          {isPending ? "Consultando…" : "Perguntar"}
        </Button>
        {hasReadyDocuments && (
          <Typography variant="caption" color="text.secondary">
            Busca semântica ativa · documentos indexados
          </Typography>
        )}
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {result && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={2}>
            <Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", mb: 1 }}>
                <Typography sx={{ fontWeight: 600, fontSize: 14 }}>Resposta da IA</Typography>
                {result.hasIndexedDocuments && (
                  <Chip
                    size="small"
                    color={result.usedLookupKnowledge ? "primary" : "default"}
                    label={result.usedLookupKnowledge ? "Consultou documentos" : "Não consultou documentos"}
                  />
                )}
              </Box>
              <Typography
                variant="body2"
                sx={{ whiteSpace: "pre-wrap", bgcolor: "background.default", borderRadius: 2, p: 1.5 }}
              >
                {result.reply}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {result.inputTokens + result.outputTokens} tokens · {result.inputTokens} in / {result.outputTokens} out
              </Typography>
            </Box>

            {result.hasIndexedDocuments && (
              <>
                <ChunkList title="Trechos encontrados (busca direta com sua pergunta)" chunks={result.directChunks} />
                {result.lookupCalls.length > 0 && (
                  <Stack spacing={1.5}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                      Consultas feitas pelo agente via lookup_knowledge
                    </Typography>
                    {result.lookupCalls.map((call, index) => (
                      <Box key={`${call.query}-${index}`} sx={{ pl: 1.5, borderLeft: 2, borderColor: "divider" }}>
                        <Typography variant="caption" sx={{ display: "block", mb: 1 }}>
                          Query: <strong>{call.query}</strong>
                        </Typography>
                        <ChunkList title={`Trechos retornados (${call.chunks.length})`} chunks={call.chunks} />
                      </Box>
                    ))}
                  </Stack>
                )}
              </>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
