# ADR-003: Inngest for Async Message Processing

> **Substituída** pelo [ADR-008](008-vercel-workflow.md) (dez/2026).

## Status
Accepted

## Context
Channel webhooks (WhatsApp Cloud API, Telegram, and the website chat API) must respond quickly. (Originalmente eram webhooks do Chatwoot Agent Bot; o Chatwoot foi substituído pelos canais nativos.) Running Claude + tools can take 5–30 seconds, so processing cannot block the webhook response.

## Decision
Use Inngest as a durable event queue via the `EventBus` port (`InngestEventBus` adapter):
1. Webhook receives message → persists to DB → `EventBus.emit(message.received)` → responds 200 immediately.
2. Inngest worker picks up event → runs agent → sends reply through the conversation's `MessagingChannel` adapter.

Key configurations:
- `concurrency: 1 per conversationId` — prevents double replies when patient sends multiple messages quickly.
- `retries: 2` — automatic retry on transient failures.
- `onFailure` → inserts into `webhook_failures` table (DLQ) for manual replay.

Outras funções no mesmo Inngest: `ingest-kb-document`, `followup-dispatch` (cron a cada 15 min; hoje são workflows por evento, ver ADR-008) e `classify-lead` (debounce de 30 min por conversa).

## Consequences
- Webhook always responds in <1s.
- Message processing is resilient to transient failures.
- Inngest dashboard provides observability for free.
- One additional dependency (Inngest Cloud), but free tier covers MVP scale.
