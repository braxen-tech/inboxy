# ADR-008: Vercel Workflow no lugar do Inngest

**Situação:** aceita (dez/2026). Substitui o [ADR-003](003-inngest-over-sync.md).

## Contexto
Queremos o mínimo de fornecedores fora da Vercel. O Inngest rodava a IA, a ingestão de documentos, o follow-up (cron de
15 min) e a classificação de leads (debounce de 30 min). O Vercel Queues (beta) não tem limite por chave nem debounce; o
Vercel Workflow tem passos duráveis, `sleep` sem limite, hooks e tokens de início únicos, que cobrem tudo isso.

## Decisão
- `EventBus` → `WorkflowEventBus` inicia runs com `start()` (`src/workflows/`).
- **Uma resposta por vez por conversa:** passo que pega `conversations.agent_lock_until` (espera até ~5 min com
  `RetryableError`); o Workflow não tem limite de concorrência por chave.
- **Mensagem duplicada:** token de início `message.received:<id>` guardado por 1 dia (`HookConflictError` = ignorar).
- **Debounce de leads:** um run por conversa espera 30 min de silêncio num hook; cada mensagem nova faz `resumeHook`.
- **Follow-up por evento, sem polling:** após cada resposta da IA, um run por conversa dorme até o cliente completar
  `followup_idle_minutes` de silêncio e manda o follow-up automático (cada resposta nova acorda o run, que recalcula).
  Follow-ups agendados pela IA viram um run que dorme até `scheduled_at`. O Vercel Cron diário só faz uma varredura de
  segurança (no Hobby o cron é diário).

## Consequências
- Sem chaves nem painel externo; runs ficam em Vercel → Observability → Workflows.
- Recursos marcados como experimentais no SDK (`experimental_hook`) foram usados para deduplicar; se mudarem, a trava
  `processing_lock_until` e o `external_message_id` UNIQUE continuam evitando respostas duplicadas.
