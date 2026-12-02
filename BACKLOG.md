# Backlog - Escalabilidade & Performance

## 🔴 Alta Prioridade (para 100+ usuários)

### Cache Layer - Vercel KV
- [ ] **Cal.com slots cache** (2min TTL)
  - Impacto: -100-200ms por slot check
  - Effort: 1-2h
  - ROI: Alto
  - Arquivo: `src/infrastructure/adapters/cal-com/adapter.ts`

- [ ] **Distributed rate limiter** (Redis/KV)
  - Impacto: -40% compute, funciona em múltiplas instâncias
  - Effort: 1-2h
  - ROI: Alto
  - Arquivo: `src/infrastructure/security/rate-limiter.ts` (existe, mas hoje não é importado por nenhuma rota; a API do widget tem limite próprio)

- [ ] **KB/system prompt cache** (30min TTL)
  - Impacto: -80% Supabase queries
  - Effort: 1-2h
  - ROI: Médio
  - Arquivo: `src/application/use-cases/process-incoming-message.ts` (o prompt já usa cache da Anthropic; este item é o cache das consultas ao Supabase)

### Database Optimizations
- [ ] **Connection pooling** (Supabase PgBouncer)
  - Effort: 15min
  - ROI: Alto
  - Doc: Settings → Connection pooling

- [ ] **Índice BRIN em `messages.created_at`**
  - Impacto: -50% query time em históricos
  - Effort: 15min
  - Fazer numa migração nova (a numeração atual passa de 00054; os arquivos 00004–00006 citados antes têm outro conteúdo)

- [x] **`processing_lock_until` lock ativo** (feito)
  - Coluna em `00001_initial_schema.sql`; trava de 60 s em `src/application/services/conversation-lock.ts`, junto com a concorrência 1 por conversa no Inngest

### Claude Integration
- [ ] **Backoff exponencial com retry**
  - Impacto: Resiliência em 429 (rate limit)
  - Effort: 1-2h
  - Arquivo: `src/infrastructure/adapters/claude/adapter.ts` (hoje há o retry padrão do AI SDK e 2 retries do Inngest; falta backoff específico para 429)

## 🟡 Média Prioridade (para 1000+ usuários)

- [ ] **Message table partitioning** (por mês)
  - Impacto: -70% query time em tabelas grandes
  - Effort: Alto (reindex necessário)
  - Fazer numa migração nova

- [ ] **Full-text search** no histórico
  - Impacto: UX (search rápido)
  - Effort: 2-3h
  - Onde: busca do Inbox (`src/app/(dashboard)/[orgSlug]/inbox/`) + índice `tsvector` numa migração nova

- [ ] **Materialized views** para dashboard stats
  - Impacto: Dashboard carrega <100ms
  - Effort: 2-3h
  - Fazer numa migração nova

- [ ] **Cal.com concurrent booking handling**
  - Impacto: UX (retry automático com próximo slot)
  - Effort: 2-3h
  - Arquivo: `src/infrastructure/tools/book-calendar-appointment.ts`

## 🟢 Baixa Prioridade (melhorias UX/ops)

- [ ] **HTTP CDN cache headers**
  - Effort: 30min
  - Arquivo: `src/middleware.ts`

- [ ] **Supabase Realtime** para conversas ao vivo
  - Effort: 2h
  - ROI: Baixo

- [x] **Vector embeddings** para KB search (pgvector) (feito)
  - Voyage `voyage-3` + pgvector, migração `00013_kb_rag.sql`, ferramenta `lookup_knowledge`

---

## Notas

- **Foco**: Cache layer (KV) primeiro
- **Então**: Database indices + connection pooling
- **Depois**: Particionamento e materialized views

Data criado: 2026-05-18
Última atualização: 2026-12-02
