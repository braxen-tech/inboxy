# AGENTS.md — como trabalhar neste repositório

Inboxy é um SaaS multi-empresa: agente de IA que atende no WhatsApp, no Telegram e no chat do site, com Inbox
humano, agenda (Google Agenda), cobrança pelo chat (Asaas, Mercado Pago, Stripe), Leads, loja, produtos digitais e cursos. O que cada empresa vê depende só do plano. Visão geral das
funcionalidades e do que precisa rodar em produção: [README.md](README.md). Operação: [docs/runbook.md](docs/runbook.md).

## Stack

- Next.js 16 (App Router), React 19, MUI 9, TypeScript
- Supabase (Postgres + Auth + Storage), pgvector para a base de conhecimento
- Vercel Workflow (`workflow`) para jobs assíncronos (processar mensagem, ingestão de documentos, follow-up, classificação de leads) e Vercel Cron diário
- Vercel AI Gateway para o modelo da plataforma (com troca automática de provedor); BYOK vai direto ao provedor
- AI SDK 6 (`ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`); modelo padrão em `src/lib/agent-models.ts`
- Vercel AI Gateway para embeddings (`src/infrastructure/adapters/embeddings/`); Resend para e-mail; Stripe e Asaas para pagamentos
- Vitest para testes

## Comandos

```bash
npm run dev            # app em localhost:3000
npx workflow web       # painel local dos workflows
npm run lint
npm test               # vitest run
npx tsc --noEmit       # typecheck
npm run build
```

Antes de commitar: `npx tsc --noEmit`, `npm run lint` e `npm test` verdes.

## Arquitetura (ports & adapters)

| Pasta | O que vai lá |
|-------|--------------|
| `src/domain/` | Entidades e portas (interfaces). Sem dependências externas. |
| `src/application/` | Casos de uso (`use-cases/`) e serviços (`services/`). Depende só do domínio. |
| `src/infrastructure/` | Adaptadores (Meta, Telegram, web, Claude/OpenAI, Google Agenda, Asaas, Stripe, embeddings, pgvector), ferramentas da IA (`tools/`) e repositórios |
| `src/workflows/` | Jobs assíncronos (Vercel Workflow), iniciados por `WorkflowEventBus` e `src/workflows/start.ts` |
| `src/app/` | Rotas e telas do Next.js. Camada fina: chama serviços e casos de uso. |
| `src/lib/` | Regras puras e utilitários (planos, autorização, modelos de IA, leads, CSV) |
| `supabase/migrations/` | Esquema do banco |
| `tests/unit/` | Testes do Vitest |

Decisões de arquitetura: [docs/adr/](docs/adr/).

## Convenções

- **Idioma:** toda a interface e as mensagens para o usuário em português do Brasil, tratando por "você".
  Código, nomes e comentários em inglês.
- **Autorização:** toda server action e rota do painel começa com `requireOrgMemberWithFeature` ou
  `requireOrgAdminWithFeature` (`src/lib/authz-server.ts`), passando os recursos do plano que liberam a ação
  (basta um). Sem recurso, só exige membro ou admin. Não existe mais módulo empresa/criador.
  Escritas usam o client admin (`getAdminClient`) depois dessa checagem, sempre filtrando por `organization_id`.
- **Validação:** entradas de server actions com `zod/v4`. Formulários validam na tela com o mesmo schema antes de
  enviar (`src/lib/form-schemas.ts`, campos prontos em `src/lib/validation.ts`: telefone, CPF/CNPJ com dígito
  verificador, CEP, R$, e-mail, cor). Telefone, CPF, CNPJ, CEP e dinheiro usam máscara: `MaskedTextField` (MUI) ou
  `MaskedInput` (loja), com as regras em `src/lib/masks.ts`.
- **Migrações:** arquivos novos em `supabase/migrations/` com o próximo número (`000NN_nome.sql`), aditivas e
  com RLS. Nunca edite uma migração já aplicada. Aplicar em produção só com o OK do responsável.
- **Segredos:** nunca no código nem em commits. Credenciais das empresas (tokens de canal, chaves de API, Google Agenda,
  provedores de pagamento) ficam criptografadas com `ENCRYPTION_KEY` (`AesSecretStore`).
- **IA:** ferramentas novas em `src/infrastructure/tools/`, registradas em `bootstrap.ts` e habilitadas em
  `resolveEnabledToolsForOrg` (`src/lib/plans.ts`). Preço e valores são sempre calculados no servidor, nunca pela IA.
- **Planos e recursos:** cada recurso vendável existe uma vez em `src/lib/plan-features.ts`; cada plano lista os seus
  em `includes` (`src/lib/plans.ts`). Cards, tabela de comparação e bloqueios leem dali. Verifique acesso com
  `hasFeature` / `resolveEntitlements`, que já aplicam as exceções por empresa (`organizations.feature_overrides`,
  editadas no /admin).
- **Jobs:** efeitos demorados (IA, ingestão, e-mails em massa) vão para um workflow em `src/workflows/`, não para o request.
- **UI:** componentes MUI e ícones `lucide-react`. Siga [docs/design-system/](docs/design-system/).
- **Testes:** regra nova em `src/lib/` ou em serviço ganha teste unitário em `tests/unit/`.

## Documentação

Mudou algo que um documento descreve (variável de ambiente, rota, fluxo, limite de plano)? Atualize o README, o
runbook ou o plano correspondente no mesmo commit.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
