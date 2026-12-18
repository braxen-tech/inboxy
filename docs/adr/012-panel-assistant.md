# ADR 012: Assistente do painel (independente de canal)

**Status:** aceito (etapas 1 e 2: leitura e ações com confirmação) · dezembro de 2026

## Contexto

O dono da empresa e a equipe querem conversar com uma IA que conhece a conta (produtos, cupons, vendas, leads,
conversas, agenda, plano e integrações) e age por eles, sempre com confirmação. O assistente começa no painel web,
mas vai precisar atender a pessoa no WhatsApp ou no Telegram dela, com as mesmas capacidades e as mesmas regras.
Esse assistente não é o agente que atende os clientes finais (`src/infrastructure/tools/bootstrap.ts`).

## Decisão

Quatro camadas. Só a última conhece o canal.

1. **Ator** (`src/application/services/assistant/actor.ts`): quem fala, lido do banco a cada mensagem: empresa,
   usuário, papel (RBAC, ADR 011) e recursos do plano. Nunca vem do cookie nem do modelo. O painel resolve a partir
   da sessão (`src/lib/assistant-web.ts`). Um canal externo vai resolver a partir de um número vinculado.
2. **Skills** (`src/infrastructure/tools/assistant/`): cada uma declara, com `defineSkill`, o nome, a descrição, o
   schema zod, o tipo (`read` ou `write`), a permissão e os recursos do plano, e implementa `execute(ctx, input)`.
   - A lista única fica em `index.ts`.
   - `buildAssistantTools` monta as ferramentas do AI SDK com as skills que o ator pode usar. `runSkill` checa a
     permissão de novo, valida a entrada, limita o tamanho do resultado e esconde erros inesperados.
   - Escritas usam `needsApproval`: o modelo propõe, a pessoa confirma e só então o servidor executa.
   - A regra de acesso é pura (`isSkillAllowed` em `src/lib/assistant.ts`).
3. **Turno** (`src/application/services/assistant/agent.ts`): `prepareAssistantTurn` cuida de:
   - cota mensal por plano (`ASSISTANT_QUOTAS`, separada das respostas aos clientes);
   - conversa e mensagens (`assistant_threads` e `assistant_messages`, migrações 00088 e 00089, com coluna `channel`);
   - mescla segura do que o canal mandou (`mergeIncomingMessage`): o servidor é a fonte do histórico, e de uma
     confirmação só aproveita o "aprovado ou não";
   - janela de contexto (`planContextWindow`, `compactOldToolOutputs`);
   - instruções em duas partes: regras fixas em cache de prompt e um contexto curto com data, empresa, papel, tela
     aberta, resumo do negócio e resumo da conversa.

   Ele devolve um `ToolLoopAgent`. `finishAssistantTurn` grava o turno. `refreshThreadSummary` dobra as mensagens
   antigas num resumo e roda depois da resposta.
4. **Canal:** o painel é `POST /api/assistant/[orgSlug]` (stream de UI messages) mais
   `src/components/assistant/assistant-panel.tsx` (botão na barra superior, ⌘J e "Perguntar ao assistente" no ⌘K).
   WhatsApp ou Telegram serão um webhook que resolve o ator, chama `prepareAssistantTurn`, usa `agent.generate()` e
   mostra as confirmações pendentes (`pendingApprovals`) como "Responda CONFIRMAR".

**Modelo:** Claude Haiku 5.5 (`ASSISTANT_MODEL`), pelo AI Gateway com o mesmo fallback do agente. Custa US$ 0,10 /
0,50 por milhão de tokens, cerca de 1/20 do Sonnet 5.5, e o trabalho é escolher ferramentas e resumir os resultados.
Uma empresa com chave própria usa a chave dela.

**Dados atuais vencem o passado:** as regras obrigam a consultar preços, valores e status com uma ferramenta no
próprio turno. Resultados de ferramentas antigos chegam ao modelo só como uma nota curta, e o resumo não guarda
preços.

**Segurança:**
- Escopo pela empresa do ator em toda consulta.
- O que clientes escreveram (conversas, leads) é tratado como dado, nunca como instrução.
- Sem pagamentos, credenciais, equipe, plano nem exclusões.
- Cada pessoa vê só as próprias conversas (RLS e filtros no servidor).

## Ações com confirmação (etapa 2)

As escritas reaproveitam a mesma lógica das telas. O código saiu das server actions para serviços em
`src/application/services/`, que devolvem `Outcome` (`src/lib/outcome.ts`) com a chave do erro. A tela traduz a chave
e a skill também (`expectOk`), então os dois mostram a mesma mensagem.

| Skill | Serviço | Permissão e recurso |
|---|---|---|
| `create_coupon`, `set_coupon_active` | `store-discounts.ts` | org.manage, creator_store |
| `update_catalog_item` (produto digital ou curso) | `catalog-items.ts` | org.manage, digital_products ou courses |
| `save_service` | `service-offerings.ts` | org.manage |
| `edit_store_page`, `publish_store_page` | `store-page-draft.ts` + `src/lib/assistant-site.ts` | org.manage, creator_store |
| `update_agent_instructions` | `agent-instructions.ts` | org.manage |
| `move_lead` | `lead-stages.ts` | leads.write, leads |
| `reply_to_conversation` | `inbox-reply.ts` | inbox.reply, inbox |
| `send_email` (uma pessoa da base) | `person-email.ts` | org.manage, broadcasts |

**Fluxo de uma ação:**
1. O modelo chama a skill.
2. O AI SDK para (`needsApproval`) e a chamada fica salva no histórico do servidor.
3. O canal pede o resumo a `describePendingApprovals`, que monta o texto com `confirmation(ctx, input)` a partir da
   entrada salva, consultando nomes no banco. O painel só libera "Confirmar" depois que o resumo chega.
4. A resposta da pessoa volta. O servidor só aproveita o "sim ou não" e executa a entrada que ele mesmo guardou.

**A página da loja:** as mudanças viram ações do redutor do editor (`applyPageAction`) aplicadas ao rascunho. Assim o
resultado é igual a fazer a mudança à mão, e publicar é uma ação à parte. Nenhuma skill remove seções: esconder dá
para desfazer.

**Depois de uma ação:** o painel dispara `inboxy:assistant-changed` e chama `router.refresh()`. O editor, quando
está aberto, recarrega o rascunho.

**O assistente no editor:** o editor é tela cheia, fora do layout do painel. Por isso monta o assistente com
`StandaloneAssistant` (MUI sem `CssBaseline`) e tem o botão "Assistente" no cabeçalho.

## Próximas etapas

- **Memória do negócio:** fatos confirmados pela pessoa ("Lembrar disso?") e busca híbrida (pgvector com
  `tsvector`) nas conversas antigas.
- **Canais externos:** vincular o WhatsApp ou o Telegram da pessoa e montar o webhook do assistente. As confirmações
  viram "Responda CONFIRMAR" com o mesmo resumo.
- **Mais ações:** criar produto digital (precisa de arquivo), editar aulas, depoimentos e perguntas da página.
- **MCP:** o servidor MCP pode passar a montar suas ferramentas a partir de `ASSISTANT_SKILLS`.
