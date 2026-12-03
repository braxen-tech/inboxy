# ADR-007: Feature Roadmap — Plug-In Architecture

## Status
Accepted

## Context
The MVP is minimal in product surface but maximal in code extensibility. Each future feature plugs into an existing port/interface without modifying the core message processing pipeline.

## Roadmap

Situação em dez/2026 na última coluna.

| Version | Feature | Integration Point | Situação |
|---------|---------|-------------------|----------|
| **MVP** | Contextual conversation | Core `ProcessMessageUseCase` + `ClaudeAdapter` | Entregue |
| **v1.1** | Agendamento (Cal.com, trocado pelo Google Agenda em dez/2026) | `CalendarProvider` port + `ScheduleAppointmentTool` | Entregue (`book_calendar_appointment`) |
| **v1.2** | Inbox + human handoff | `conversations.status` + pause agent when `status=human` | Entregue (`pending`/`open`/`closed`) |
| **v1.3** | Stripe billing | `BillingProvider` port + plan gating in use case | Entregue |
| **v1.4** | RAG (large KB) | `KnowledgeRetriever` port + `LookupKnowledgeTool` | Entregue |
| **v1.5** | PDF/DOCX upload | Supabase Storage + ingest job + RAG pipeline | Entregue |
| **v1.6** | WhatsApp HSM templates | `MessagingChannel.sendTemplate()` extension | Pendente |
| **v1.7** | Multi-channel | New `MessagingChannel` adapter | Entregue: Telegram e chat do site |
| **v2** | ElevenLabs voice | `VoiceChannel` port or voice adapter | Pendente |
| — | Cobrança pelo chat | `PaymentProvider` port (Asaas) + payment tools | Entregue |
| — | Leads (etapa 1) | `classify-lead` job + lead tools | Entregue |
| — | IA própria (BYOK) | `AgentRunParams.ai` + `createLanguageModel` | Entregue |
| — | Campanhas por e-mail (Leads etapa 2) | Resend + unsubscribe | Pendente |

## Decision
Each version's work is isolated to:
1. Implementing an adapter or tool (new files).
2. Registering it in the bootstrap/DI.
3. Adding UI in the dashboard for configuration.

The core (`ProcessMessageUseCase`, webhook handler, Inngest pipeline) remains unchanged.

## Consequences
- Developers can work on features in parallel without merge conflicts in core files.
- Each feature can be feature-flagged per organization via `tools_enabled`.
- Rollback of any feature = remove from registry, no code changes in core.
