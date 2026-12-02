# Leads e campanhas por e-mail (etapas 1 e 2)

> **Status (dez/2026):** etapa 1 (Leads) entregue e em produção, com a migração `00053_leads.sql` aplicada. A etapa 2 (campanhas por e-mail) está pendente e depende das variáveis `RESEND_WEBHOOK_SECRET` e `UNSUBSCRIBE_SIGNING_SECRET` na Vercel.

## Objetivo
A empresa vê todos os clientes que conversaram com ela, já organizados pela IA, e manda uma campanha por e-mail
para um grupo em poucos cliques. A campanha leva o cliente de volta para a conversa, onde a IA agenda e cobra.
Diferencial: **a IA monta e classifica a lista sozinha**, e o resultado da campanha é medido em vendas, não só em aberturas.

## O que já existe e será reaproveitado
- `contacts` (telefone, nome, `metadata`) e `conversations`, criados a cada conversa no WhatsApp ou Telegram.
- `orders` com `contact_id`, status `paid` e `paid_at`, vindos da cobrança pelo chat.
- `book_calendar_appointment` recebe o e-mail do cliente, mas hoje **não o salva no contato**.
- `email_broadcasts` (migração 00037), `sendBroadcast` e `sendEmail` (Resend). Hoje servem só ao módulo Criador,
  enviam para `users` com papel `end_user`, sem descadastro nem métricas.
- Inngest para jobs em segundo plano.

## Etapa 1: tela de Leads

### Banco (migração aditiva)
- `contacts`:
  - colunas novas: `email`, `email_consent` (bool), `email_consent_at`, `unsubscribed_at`;
  - `lead_status` e `lead_summary` (uma frase escrita pela IA);
  - `interests text[]` (ex.: "banho", "tosa");
  - `last_contact_at`, `total_paid_cents` e `paid_orders_count`.
- Índices por `(organization_id, lead_status)` e `(organization_id, last_contact_at)`.
- `lead_status`:

  | Status | Significado |
  |---|---|
  | `novo` | conversou, sem intenção clara |
  | `interessado` | pediu preço ou serviço |
  | `aguardando_pagamento` | tem cobrança em aberto |
  | `cliente` | pagou ou agendou |
  | `perdido` | link expirou ou disse que não quer |

  "Inativo" não é guardado: sai do filtro por `last_contact_at`.

### Como os dados chegam
- **E-mail:** ao agendar, a ferramenta grava o e-mail no contato. Uma ferramenta nova, `save_contact_email`, grava
  quando o cliente informa o e-mail em outra situação.
- **Consentimento (LGPD):**
  - Nova ferramenta `record_marketing_consent`.
  - No prompt: depois de agendar ou pagar, a IA pergunta uma vez se o cliente quer receber novidades por e-mail.
  - Só "sim" grava `email_consent = true`.
- **Pagamentos:** `applyPaymentEvent` atualiza `total_paid_cents` e `paid_orders_count` e põe `cliente`.
  Cobrança vencida ou cancelada sem outra paga põe `perdido`.
- **Classificação pela IA:**
  - Um job Inngest roda 30 minutos após a última mensagem da conversa.
  - Usa um modelo barato (Haiku) com saída estruturada para preencher `lead_status`, `interests` e `lead_summary`.
  - Os status vindos de pagamento têm prioridade sobre a classificação.
- **Contatos antigos:** um script único preenche `last_contact_at` e os totais a partir das conversas e pedidos.

### Tela `/{org}/leads` (módulo Atendimento, admin e agente)
- Tabela MUI (DataGrid ou Table):
  - colunas: nome, canal, status (chip), interesses, último contato, total pago, e-mail;
  - um ícone mostra se aceitou marketing.
- Filtros:
  - status, interesse, canal;
  - "sem contato há X dias";
  - "aceitou e-mail";
  - busca por nome ou telefone.
- Clique no lead: painel lateral com o resumo da IA, histórico de cobranças e o botão "Abrir conversa" (leva ao Inbox).
- Ações:
  - exportar CSV (só admin);
  - "Criar campanha com este filtro", que leva à etapa 2 com o segmento pronto.
- Item "Leads" no menu, no grupo Atendimento.

### Testes
- Unitários: regra de prioridade de status, cálculo de totais e parser da saída da IA.
- Integração das ferramentas `save_contact_email` e `record_marketing_consent`.
- Filtros da consulta.

## Etapa 2: campanhas por e-mail

### Banco (migração aditiva)
- `campaigns`:
  - `id`, `organization_id`, `name`, `subject`, `body_html`;
  - `segment jsonb`: o filtro da tela de Leads;
  - `status`: `draft`, `scheduled`, `sending`, `sent` ou `failed`;
  - `scheduled_at`, `sent_at`, `created_by`;
  - contadores: enviados, entregues, abertos, cliques, descadastros e vendas.
- `campaign_recipients(campaign_id, contact_id, email, status, provider_message_id, opened_at, clicked_at, unsubscribed_at)`,
  único por `(campaign_id, contact_id)`.
- `email_broadcasts` continua como está, para o Criador.

### Fluxo
1. **Público:**
   - Vem do filtro de Leads ou de segmentos prontos:
     - "Pediram preço e não fecharam";
     - "Cobrança expirou";
     - "Clientes sem voltar há 30 dias";
     - "Interessados em {serviço}".
   - Sempre só quem tem e-mail, `email_consent = true` e não se descadastrou.
   - A tela mostra quantas pessoas vão receber.
2. **Mensagem:**
   - Editor simples: assunto, texto, botão com o link de chamada e um campo de cupom ou oferta.
   - Botão **"Sugerir com IA"**: gera assunto e texto a partir do segmento, dos serviços e do tom do negócio.
3. **Link que volta para a conversa:**
   - Um link `wa.me/<número>?text=...` (WhatsApp) ou `t.me/<bot>?start=camp_<id>` (Telegram) com um código da campanha.
   - Quando o cliente chega por ele, a conversa fica marcada com a campanha.
   - A IA recebe a oferta da campanha no contexto.
4. **Envio:**
   - Job Inngest em lotes (respeitando o limite do Resend), com nova tentativa em caso de falha.
   - Pode enviar na hora ou agendar.
   - Prévia: e-mail de teste para o próprio admin.
5. **Descadastro:**
   - Link assinado (HMAC) em todo e-mail, mais o cabeçalho `List-Unsubscribe` (um clique).
   - Página pública confirma; o contato não recebe mais nada.
6. **Métricas:**
   - Webhook do Resend em `/api/webhooks/resend`, para entregue, aberto, clique e devolução.
   - **Vendas atribuídas:** pedido pago de um contato da campanha até 7 dias depois do envio.

### Tela `/{org}/campaigns`
- Lista com status, público e números (enviados, abertos, cliques, vendas em R$).
- Assistente em 3 passos: Público → Mensagem → Revisar e enviar.
- Detalhe da campanha com a lista de quem recebeu.

### Limites e segurança
- Teto de envios por mês por plano. Mostra o uso e bloqueia ao atingir.
- Só admin cria e envia campanha.
- Conteúdo sanitizado.
- Rodapé obrigatório com o nome do negócio e o descadastro.
- O remetente é o domínio da Braxen com o nome do negócio (ex.: "Pet Shop X via Inboxy"). Domínio próprio fica para depois.

### Testes
- Unitários: montagem do segmento (consentimento e descadastro sempre aplicados), assinatura do descadastro, atribuição de vendas.
- Job de envio com Resend mockado: lotes, falhas e idempotência (não reenviar para quem já recebeu).
- Webhook do Resend: assinatura e atualização dos contadores.

## Pré-requisitos
- Domínio no Resend: já verificado.
- Variáveis `RESEND_WEBHOOK_SECRET` e `UNSUBSCRIBE_SIGNING_SECRET` no Vercel.

## Fora destas etapas
- Campanhas por WhatsApp com modelos aprovados pela Meta (etapa 3).
- Automações recorrentes (ex.: "lembrar quem sumiu há 30 dias", todo dia).
- Domínio de envio próprio por empresa.
- Testes A/B.

## Ordem sugerida
1. Migração e captura de e-mail e consentimento: começa a juntar dados já.
2. Status por pagamento e job de classificação.
3. Tela de Leads.
4. Migração de campanhas, editor e descadastro.
5. Envio por Inngest e webhook do Resend.
6. Atribuição de vendas e tela de resultados.

Estimativa: etapa 1 com 3 a 4 dias de trabalho; etapa 2 com 4 a 5 dias.
