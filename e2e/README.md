# Testes E2E (Playwright)

Rodam contra o **staging** (ou um app local), nunca produção: `e2e/config/guard.ts` recusa qualquer outro Supabase/URL.
Ficam fora do `npm test`.

## Configuração
Crie `.env.e2e.local` (ignorado pelo git; nada de segredo no repositório):

```
E2E_SUPABASE_ANON_KEY=...            # anon key do staging (pública)
E2E_SUPABASE_SERVICE_ROLE_KEY=...    # service role do staging (cria contas e faz a limpeza)
# opcionais: E2E_BASE_URL, E2E_SUPABASE_URL (padrão: staging)
```
Primeira vez: `npx playwright install chromium`.

## Comandos
- `npm run e2e` — completo (antes de promover para a main)
- `npm run e2e:smoke` — 2 a 4 fluxos curtos (automático a cada push no staging)
- `npm run e2e:sweep [minutos]` — varre resíduos de execuções antigas (padrão: todos)
- `npm run e2e:ui` — modo interativo

## Isolamento e limpeza
Cada execução gera um `runId` (`e2e-<aammddhhmm>-<4 letras>`). Contas usam `<runId>+<papel>@e2e.inboxy.test`
(domínio `.test` não entrega e-mail). A limpeza roda no fim de cada teste (mesmo se falhar), no `globalTeardown`
(resíduos com mais de 1 h) e no `e2e:sweep`. Só apaga usuários cujo e-mail passa em `isE2eEmail` e as empresas
que eles possuem (as demais tabelas caem em cascata). Coberto por `tests/unit/e2e/`.

## Estrutura
`config/` ambiente e guarda · `support/` runId, limpeza, cliente admin · `fixtures/` `createAccount` e page objects ·
`pages/` page objects · `specs/smoke` e `specs/full`. Para um fluxo novo: page object em `pages/`, registre em
`fixtures/index.ts`, spec em `specs/`.
