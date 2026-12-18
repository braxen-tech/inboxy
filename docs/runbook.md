# Operations Runbook

## Deployment

### Prerequisites
1. Supabase project created and migrations applied
2. Vercel Workflow (automatic on Vercel) and `CRON_SECRET` set
3. `PLATFORM_ADMIN_EMAILS` and Resend configured (invites)
4. Environment variables set in Vercel

## Planos, trial e fim do piloto

### Stripe (sandbox e produção)
Cada plano tem 2 preços recorrentes em BRL com lookup key `inboxy_{agenda|starter|professional|business|byok}_{monthly|annual}`
(anual = 10× o mensal). O código acha o preço pela lookup key, então os IDs podem mudar entre sandbox e produção.
Webhook `https://<domínio>/api/webhooks/stripe` com `customer.subscription.created`, `customer.subscription.updated`,
`customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.payment_succeeded`,
`invoice.payment_failed` e `checkout.session.completed`; o segredo vai em `STRIPE_WEBHOOK_SECRET`. No portal do
cliente (Stripe → Settings → Billing → Customer portal), libere troca entre esses preços, atualização de cartão e
cancelamento.

O `STRIPE_SECRET_KEY` precisa ser da **mesma conta e do mesmo modo** (teste ou produção) em que os preços foram
criados. Se não for, o checkout mostra "Este plano ainda não está disponível" e o log registra `Stripe price not found`
com a lookup key.

**Onde a empresa gerencia:** menu Configurações → Assinatura (só o dono). A página mostra o plano, o status, o uso e
o botão **Gerenciar assinatura**, que abre o portal do Stripe (faturas, cartão, troca de plano, cancelamento). Para
quem já assina, "Mudar para este plano" abre o portal direto na confirmação da troca, com o valor proporcional
(`flow_data: subscription_update_confirm`). Se o Stripe recusar esse fluxo, abre a página inicial do portal.

A tabela de comparação dos planos cabe sem rolar para o lado a partir de ~780px; abaixo disso rola com os nomes dos
recursos fixos. Se a página foi aberta antes de um deploy, clicar num plano mostra "O Inboxy foi atualizado.
Recarregando a página…" e recarrega (o log da Vercel mostra `Failed to find Server Action`, que é esperado).

### Recursos por plano e exceções por empresa
- **Mudar o que um plano inclui:** editar `includes` do plano em `src/lib/plans.ts` (recursos do catálogo
  `src/lib/plan-features.ts`) e fazer deploy. Cards, tabela de comparação e bloqueios mudam juntos.
- **Liberar ou bloquear algo só para uma empresa** (piloto, parceiro, negociação): `/admin` → ⋯ → Editar →
  "Exceções ao plano". "Do plano" segue o plano, mesmo se ele mudar. Usuários e respostas de IA por mês vazios seguem
  o plano; um limite preenchido também vale durante o trial. Preencha o motivo. Fica em
  `organizations.feature_overrides` (migração `00061`) e no `audit_log`.
- **Conferir o que uma empresa tem:**
  `select subscription_plan, feature_overrides from organizations where slug = '<slug>';`
- Bloquear agenda, loja, cobrança pelo chat, base de conhecimento ou follow-up tira na hora as ferramentas da IA
  correspondentes. Os recursos de canais, Inbox, Leads e suporte são informativos (aparecem na comparação).

### O que acontece
- Empresa nova nasce com `subscription_status = 'incomplete'` e só usa o painel depois de escolher um plano.
- Trial de 14 dias (uma vez por empresa), 300 respostas de IA no trial (sem limite no Conecte sua IA).
- Conecte sua IA sem chave ou com chave recusada: a IA não responde e as conversas vão para a equipe.
- Pagamento falhou → `past_due` → painel bloqueado até o cartão ser atualizado em Gerenciar assinatura.

### Encerrar o piloto (ordem)
1. Preços e webhook criados na Stripe de produção; `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` de produção.
2. Aplicar `00057_plans_trial_byok.sql` (aditiva) e fazer o deploy.
3. Tirar `INBOXY_PILOT_MODE` da Vercel e fazer o redeploy.
4. Aplicar `00058_end_pilot.sql`: empresas do piloto passam a `incomplete` e escolhem o plano no próximo login.
   Canais, conversas e instruções continuam como estão.

## Pilot mode (acesso gratuito, legado)

Durante o piloto, novos usuários entram sem Stripe Checkout. A org recebe plano **Business** no banco com `subscription_id = 'pilot'`.

### Ativar

1. Vercel → Environment Variables → `INBOXY_PILOT_MODE=true` (Production)
2. Redeploy

Comportamento: paywall desligado, nav **Assinatura** oculta, quota alta (1M mensagens).

### Desativar (forçar plano)

1. Remover `INBOXY_PILOT_MODE` ou setar `false`
2. Redeploy

Orgs com `subscription_id = 'pilot'` passam a ser redirecionadas para checkout no próximo acesso.

Listar orgs piloto:

```sql
SELECT id, slug, name, subscription_plan, created_at
FROM organizations
WHERE subscription_id = 'pilot';
```


### Acesso: master admin, empresas, equipe e módulos

Três níveis:

| Quem | Como entra | O que vê |
|------|-----------|----------|
| **Master admin (Braxen)** | e-mail listado em `PLATFORM_ADMIN_EMAILS` (Vercel) | `/admin`: empresas (convidar, plano, exceções, suspender, remover) e `/admin/users` (pessoas, suspender conta, reenviar convite, histórico) |
| **Dono da empresa** | cadastro em `/signup` ou convite do master admin (`organizations.owner_user_id`) | tudo do plano + assinatura + convidar e alterar admins |
| **Admin da empresa** | convite do dono em **Equipe** | tudo do plano + convidar e alterar agentes e leitura (não mexe em admins nem na assinatura) |
| **Agente** | convite em **Equipe** | só o **Inbox** (próprias conversas e fila), leads e cobrança no chat |
| **Leitura** | convite em **Equipe** | só o **Inbox**, todas as conversas, sem responder nem alterar |
| **Cliente (aluno/comprador)** | cadastro no portal `/portal/<empresa>` ou link da compra | só o portal; nunca é membro de empresa |

Permissões de cada papel: `src/lib/permissions.ts` ([ADR 011](adr/011-rbac.md)). No banco, as políticas RLS usam
`private.is_org_member` e `private.is_org_admin` (migração `00084`), que contam o dono e ignoram empresas suspensas.

**Conta de master admin:** cada ambiente tem o próprio Supabase, então a conta precisa existir em cada um. Crie no painel
do Supabase (Authentication → Users → Add user, com convite ou auto-confirmação) com um e-mail que já esteja em
`PLATFORM_ADMIN_EMAILS` daquele ambiente (em staging, a variável da branch `staging` substitui a geral). Quem está
nessa lista nunca ganha empresa automática no login e cai direto em `/admin`.

**Pessoas (`/admin/users`):**
- **Suspender** uma conta bloqueia o login em todas as empresas e no portal (ban no Supabase Auth). A sessão aberta
  para no próximo clique (o painel confere `banned_until`). Não dá para suspender a si mesmo nem outro e-mail de
  `PLATFORM_ADMIN_EMAILS`. **Reativar** tira o ban.
- **Reenviar convite** gera um link novo (o anterior para de funcionar) e mostra o link para copiar.
- **Histórico:** clique na seta da linha. Vem do `audit_log` (`user_id` = quem fez, `details.target_user_id` = com quem).
- Consultar a trilha direto no banco:
  `select created_at, action, user_id, details from audit_log where details->>'target_user_id' = '<id>' or user_id = '<id>' order by created_at desc;`
- **`audit_log` só aceita INSERT** (gatilho `audit_log_append_only`). Para uma limpeza por retenção, com o OK do
  responsável: `alter table audit_log disable trigger audit_log_append_only;` → `delete ...` → `enable trigger`.

- Cadastro aberto: qualquer empresa cria a conta em `/signup`; o primeiro login cria a empresa (`ensureUserOrganization`) e o onboarding pede o plano com cartão. O `/admin` só gerencia empresas existentes (e ainda pode convidar uma empresa).
- Convites: link `/invite/<token>` (vale 7 dias, guardado só como hash), enviado via Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). A tela também mostra o link para copiar caso o e-mail não chegue.
- **Acesso por plano:** o menu e as telas dependem só dos recursos do plano mais as exceções da empresa (`/admin` → "Plano e exceções"). A coluna `organizations.modules` não é mais lida. Para liberar algo a uma empresa sem trocar o plano, use uma exceção.
- **Consumo e cobrança extra:** a tela Consumo lê `video_usage_records` (gravado pelo cron diário) e as respostas de IA do mês. O extra do mês anterior vira item de fatura nos dias 1 a 3 (`usage_charges`, status `pending`/`invoiced`/`skipped`/`failed`), só com `USAGE_BILLING_ENABLED=true`. Item com `failed`: confira a assinatura da empresa na Stripe e rode o cron de novo (a chave de idempotência evita cobrar duas vezes).
- **E-mails para a base:** saem pelo workflow `broadcast`; quem clica em descadastrar vai para `email_unsubscribes` e nunca mais recebe e-mails daquela empresa. E-mail travado em "Enviando": veja o run no painel de workflows.
- **Suspender** uma empresa bloqueia o dashboard e a IA para de responder. **Remover** é suave (`deleted_at`) e pode ser restaurado.

### Canais (WhatsApp, Instagram, Messenger, e-mail e Telegram)

Integrações → card do canal:

- **WhatsApp:** `phone_number_id`, access token (permanente, de usuário de sistema) e app secret do app da Meta. Depois cole na Meta a **URL do webhook** e o **verify token** mostrados no card e assine o campo `messages`.
- **Instagram Direct:** conta profissional + app da Meta da empresa com o produto Instagram (API com login do Instagram). A empresa cola o token gerado em *Configuração da API* e o app secret; o Inboxy lê o ID da conta, inscreve o app (`subscribed_apps`) e mostra URL + verify token para o webhook (campo `messages`). Token de 60 dias: o cron diário renova quando tem 7+ dias.
  - Pendente de teste com conta real: confirmar que um app só com *Standard Access* recebe Direct de qualquer pessoa (não só de quem tem papel no app). Se não receber, o app da empresa precisa de *Advanced Access* (revisão da Meta) para `instagram_business_manage_messages`.
- **Messenger:** token da Página (permissões `pages_messaging` e `pages_manage_metadata`) e app secret. Mesmo webhook e mesma regra de 24h.
- **E-mail (Gmail):** botão **Conectar Gmail** (OAuth). A IA só responde e-mails novos da caixa de entrada; ignora enviados, spam, as abas Promoções/Social/Atualizações/Fóruns, listas (`List-Unsubscribe`), respostas automáticas e remetentes "no-reply". A resposta vai na mesma conversa (`In-Reply-To`), do endereço da empresa.
- **Telegram:** token do @BotFather — o webhook é configurado automaticamente.

Cada conexão Meta/Telegram tem URL própria: `POST /api/webhooks/channel/<connectionId>`. O Gmail usa uma URL só para todas as empresas: `POST /api/webhooks/gmail?token=<GMAIL_PUSH_TOKEN>`.

**Configuração do Gmail na plataforma (uma vez, no projeto do Google Cloud do login):**
1. *Biblioteca*: ative a **Gmail API** e a **Cloud Pub/Sub API**.
2. *Pub/Sub → Tópicos*: crie o tópico (ex.: `inboxy-gmail`). Em *Permissões*, dê **Publicador do Pub/Sub** para `gmail-api-push@system.gserviceaccount.com`.
3. Crie uma **assinatura push** desse tópico com endpoint `https://inboxy.braxentech.com/api/webhooks/gmail?token=<GMAIL_PUSH_TOKEN>` (gere um segredo longo e aleatório).
4. *Google Auth Platform → Acesso a dados*: adicione `gmail.readonly` e `gmail.send`. *Clientes*: adicione o redirecionamento `https://inboxy.braxentech.com/api/integrations/gmail/callback`.
5. Vercel: `GMAIL_PUBSUB_TOPIC=projects/<projeto>/topics/inboxy-gmail` e `GMAIL_PUSH_TOKEN`.
6. `gmail.readonly` é escopo **restrito**: sem verificação do Google funciona com aviso de "app não verificado" até 100 usuários. Para passar disso, o Google exige verificação + avaliação de segurança (CASA).

O `watch` do Gmail dura 7 dias: o cron diário renova quando faltam menos de 3. Se a empresa remover o acesso na conta Google, o card fica em "Reconectar".

### Inbox e handoff IA ↔ humano

| Status | Quem responde | Aba no Inbox |
|--------|---------------|--------------|
| `pending` | IA | **Com a IA** (admin) |
| `open` sem dono | fila humana | **Não atribuídas** |
| `open` com dono | atendente | **Minhas** |
| `closed` | ninguém | **Resolvidas** (admin) |

- A IA transfere com a tool `transfer_to_human` quando o cliente pede uma pessoa ou quando o prompt define o gatilho. Com `assignee_name` (ex.: "financeiro → Ana Silva" no prompt), atribui direto ao membro da equipe.
- O prompt também pode definir o momento (antes ou depois de agendar, depois de enviar um link): a IA faz as ações que vêm antes, manda a mensagem pedida e transfere no mesmo turno.
- **Aviso de handoff** (`src/application/services/handoff-notifications.ts`, pelo módulo de notificações): sino + e-mail para o membro atribuído ou, sem atribuição, para toda a equipe; também quando o admin atribui a outra pessoa. Não repete se a conversa já estava aberta com a mesma pessoa. A empresa pode desligar o e-mail em Configurações. Sem `RESEND_API_KEY`/`RESEND_FROM_EMAIL` o e-mail fica `skipped` em `notifications`.
- Agente vê **Minhas** e **Não atribuídas** e clica em **Assumir**. Admin vê tudo e usa **Atribuir a**.
- Responder pelo Inbox tira a conversa da IA (vira `open` e atribuída a quem respondeu). **Devolver para a IA** volta para `pending`. **Nota interna** nunca vai para o cliente nem para a IA.
- **WhatsApp, Instagram e Messenger — janela de 24h:** depois de 24h sem mensagem do cliente, o envio é bloqueado (regra da Meta). E-mail não tem janela.
- Se a IA falhar 3 vezes seguidas na mesma mensagem, ou devolver uma resposta vazia, a conversa vai para a fila humana com nota interna e o cliente recebe "um atendente vai continuar".
- Se a IA respondeu mas o envio falhou (bot bloqueado, canal desconectado, janela de 24h), a conversa vai para a fila humana e a nota interna traz a resposta que não chegou, para alguém enviar.
- Atualização da tela: polling a cada 5 s.

### Contexto da IA em conversas longas

O histórico enviado ao modelo é limitado por tamanho (`src/application/services/agent-history.ts`): mensagens mais recentes até ~60 mil caracteres, mensagens gigantes cortadas (começo + fim), notas internas excluídas. Passado o limite, o começo da janela fica preso a uma mensagem "âncora" e só avança de ~8 em ~8 mensagens, para não invalidar o cache a cada resposta. O prompt, a base de conhecimento e a conversa ficam em cache (Anthropic): só a data vai entre o prompt e a conversa, e a hora vai numa nota depois do ponto de cache. Confira `cacheReadTokens` nas respostas para ver o cache funcionando.

### Google Agenda (agendamento pela IA e mentorias)

**Configuração da plataforma (uma vez, no Google Cloud — projeto do login com Google):**
1. *APIs e serviços → Biblioteca*: ative a **Google Calendar API**.
2. *Google Auth Platform → Acesso a dados*: adicione o escopo `https://www.googleapis.com/auth/calendar.events`.
3. *Google Auth Platform → Clientes* (cliente "Aplicativo da Web" do login): em **URIs de redirecionamento**, adicione
   `https://inboxy.braxentech.com/api/integrations/google-calendar/callback` (e `http://localhost:3000/...` para dev).
4. Vercel: `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (os mesmos do provider Google no Supabase).
5. *Branding*: página inicial, `/privacy` e `/terms`; domínio `braxentech.com` verificado.
6. *Público*: em **Teste**, o acesso expira em 7 dias e só vale para usuários de teste. Em **Produção** sem verificação
   funciona com aviso de "app não verificado" (até 100 usuários). Para tirar o aviso, envie para verificação
   (escopo sensível: vídeo de demonstração + justificativa).

**Por empresa:** Integrações → card **Google Agenda** → *Conectar Google Agenda* (admin). Depois, defina dias e horário
de atendimento, duração, vagas por horário, intervalo, antecedência e fuso. Serviços (Agente de IA → Instruções → Serviços e preços) podem
ter duração própria.

**Como as vagas são contadas:** a agenda do Google é a fonte de verdade. Cada evento da agenda ocupa uma vaga no
horário (conta o máximo de eventos simultâneos). Eventos "Fora do escritório" (`eventType: outOfOffice`, qualquer
idioma, só em contas Workspace) e eventos com a palavra "fechado" ou "closed" no título (comparada em lowercase, palavra
inteira: "Fechado - feriado" fecha, "Fechadura" não) fecham o período inteiro, de qualquer duração. Eventos de dia
inteiro sem essas palavras, eventos marcados como "Disponível", recusados, de local de trabalho ou aniversário são
ignorados. O limite de vagas é o do serviço pedido (`services.capacity`) ou, se vazio, o da agenda
(`calendar_connections.capacity`); todo evento conta 1 vaga. Antes de criar o evento, o Inboxy
confere a agenda de novo com uma trava curta por empresa (`calendar_connections.booking_lock_until`), então duas
pessoas não pegam a última vaga juntas. O evento tem id derivado da conversa + horário: um retry não duplica.

O refresh token fica criptografado com `ENCRYPTION_KEY` em `calendar_connections.refresh_token_enc`. As tools
`check_calendar_availability` e `book_calendar_appointment` ligam quando o plano inclui agenda (Professional, Business
ou piloto) e a conexão está ativa (`resolveEnabledToolsForOrg`, `src/lib/plans.ts`). Cada agendamento feito pelo Inboxy
fica em `appointments`.

### Cobrança pelo chat (Asaas, Mercado Pago, Stripe)

- **Sem variáveis de plataforma:** cada empresa cola a própria chave em Integrações → Pagamentos pelo chat. A chave fica criptografada em `payment_connections` (`ENCRYPTION_KEY`) e nunca volta para a tela. Sem subconta, sem split, sem taxa do Inboxy.
- **Ao conectar:** o Inboxy verifica a chave (modo teste/produção vem dela) e registra o webhook em `POST /api/webhooks/payments/<connectionId>`. Asaas: webhook criado na conta da empresa, verificado pelo header `asaas-access-token`. Mercado Pago: `notification_url` em cada cobrança, com `?token=`, e o pagamento é relido com o token da empresa. Stripe: endpoint criado na conta da empresa, assinatura verificada com o segredo que o Stripe devolve (chave restrita precisa de gravação em Checkout Sessions e Webhook Endpoints).
- **Vários provedores:** só um é o padrão (`is_default`), usado pela IA; a empresa troca no card. Desconectar apaga a chave e remove o webhook.
- **Serviços:** a tela **Pagamentos** tem a tabela de serviços com preço. A IA só cobra itens dessa tabela e o servidor calcula o total. As tools `list_billable_services`, `create_payment_link` e `check_payment_status` só aparecem com conexão ativa **e** pelo menos um serviço ativo.
- **Confirmação:** o webhook marca o pedido em `orders` como pago. Com a conversa na IA, entra a mensagem sintética "[PAGAMENTO CONFIRMADO]" e a IA continua; com um humano, vira nota interna.
- **Não confundir:** `/api/webhooks/asaas/<orgId>` é a loja do módulo Criador, e `/api/webhooks/asaas-billing` (`ASAAS_BILLING_WEBHOOK_SECRET`) é a assinatura via Asaas.
- **Webhook da loja (Criador):** exige o header `asaas-access-token` igual ao token salvo em `organizations.asaas_webhook_token_enc`. Sem token salvo, o webhook responde 401 (antes aceitava qualquer chamada).

### Conexão MCP (Claude, ChatGPT)

- **Rota:** `/api/mcp` é pública no middleware e autentica pela chave da empresa (`authenticateApiKey`). 401 = chave ausente, inválida, revogada ou plano sem `api_mcp`.
- **Chaves:** tabela `api_keys` (hash SHA-256, `scopes` read/write, `last_used_at` atualizado no máximo 1x por minuto). Revogar = `revoked_at`.
- **Teste rápido:** `claude mcp add --transport http inboxy https://<app>/api/mcp --header "Authorization: Bearer <chave>"`.
- Mensagens enviadas pelo MCP ficam registradas como da pessoa que criou a chave e tiram a conversa da IA, igual a uma resposta no Inbox.

### Chat do site (widget)

- Integrações → **Chat no site**: título, boas-vindas, cor, posição e **sites permitidos** (um domínio por linha). O card mostra o `<script>` para colar no site (`public/widget.js` com `data-key="pk_..."`).
- O widget fala com `/api/widget/config`, `/api/widget/session` e `/api/widget/messages` (polling, com limite de taxa: responde 429 em excesso).
- Cada visitante vira um contato `web:<sessão>` e a conversa aparece no Inbox com o chip "Site". Segue o mesmo pipeline (workflow) dos outros canais.
- Não aparece no site? Confira se o domínio está na lista de sites permitidos e se `NEXT_PUBLIC_APP_URL` aponta para o domínio de produção.

### Leads

- Tela **Leads** (`/{orgSlug}/leads`): status, interesses, último contato, total pago e e-mail, com filtros. Exportação CSV só para admin (`/{orgSlug}/leads/export`).
- O status vem de fatos (cobrança, pagamento, agendamento) e da IA. O workflow `classifyLeadWorkflow` roda 30 min depois da última mensagem da conversa (debounce por conversa) e preenche status, interesses e resumo. Usa a chave própria da empresa quando ela tem uma, e o modelo padrão da plataforma quando não tem.
- Lead sem classificação: confira em Vercel → Workflows se `classifyLeadWorkflow` rodou para a conversa.

```bash
# First deploy (Vercel)
vercel --prod
```

### Database Migration
```bash
# Apply migrations to Supabase
supabase db push
```

### Stripe Billing (assinatura Inboxy)

Variáveis em Vercel:

- `STRIPE_SECRET_KEY` — secret key da conta Stripe da plataforma
- `STRIPE_WEBHOOK_SECRET` — signing secret do endpoint de assinatura
- `STRIPE_PRICE_ID_STARTER` / `STRIPE_PRICE_ID_PROFESSIONAL` / `STRIPE_PRICE_ID_BUSINESS` — Price IDs de cada plano (`src/infrastructure/adapters/stripe/billing-adapter.ts`)
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- Loja do módulo Criador (Stripe Connect, **cobrança direta**): `STRIPE_CONNECT_WEBHOOK_SECRET` e `STRIPE_PLATFORM_FEE_PERCENT`.
  - A venda acontece na conta Stripe do próprio criador (painel Stripe completo): ele é o vendedor, a Stripe cobra
    a taxa dela da conta dele e responde por saldo negativo. O Inboxy só recebe a taxa da plataforma
    (`application_fee_amount`). O dinheiro nunca passa pelo saldo do Inboxy e não guardamos chave de criador.
  - Webhook: na Stripe, crie o endpoint `/api/webhooks/stripe-connect` em **"Eventos em contas conectadas"**, com
    `checkout.session.completed`, `checkout.session.async_payment_succeeded` (boleto/Pix confirmado depois),
    `customer.subscription.deleted`, `charge.refunded` e `account.updated`. O segredo vai em `STRIPE_CONNECT_WEBHOOK_SECRET`. Eventos sem conta conectada e vendas cuja conta não é a da empresa do
    metadata são ignorados.
  - Pix e boleto: o Inboxy pede `pix_payments` e `boleto_payments` na conta do criador (na criação e a cada
    sincronização de status, ex. botão "Verificar status" em Integrações) e troca o nome de exibição "Org <id>" pelo
    nome da empresa. Na plataforma, em Configurações → Pagamentos → Métodos de pagamento → **Para suas contas
    conectadas**, Pix e boleto precisam estar "Ativado por padrão". Assinaturas continuam só no cartão.
  - Reembolso e disputa: o criador resolve na tela Finanças ou no painel Stripe dele. Reembolso total remove o
    acesso (status `refunded`). A taxa da plataforma não volta sozinha no reembolso.
  - Cupons ficam na conta do criador. Contas conectadas criadas antes da cobrança direta (com a plataforma pagando
    as taxas) não mudam de configuração: precisam ser recriadas.
  - Cupom com "Vale para" um produto ou curso (migração `00087`): como o preço é criado a cada checkout (sem produto
    fixo na Stripe), a Stripe não consegue limitar o cupom. Esse cupom não ganha código digitável na Stripe: vale só
    pelo link da página do item com `?cupom=CÓDIGO`, conferido no servidor (`checkoutDiscountFor`, `src/lib/discounts.ts`).
    Cupons de "Todos os produtos" continuam digitáveis no checkout. A IA da loja recebe os cupons ativos e o link certo.
  - Oferta extra no checkout (order bump, tabela `checkout_extras`, migração `00076`): em qualquer produto digital
    ou curso (mentorias incluídas), o criador escolhe até 2 outros itens ativos e com preço, de pagamento único ou
    assinatura, com preço especial opcional (menor que o normal; em assinatura vale para todas as cobranças). A Stripe
    cobra todas as assinaturas de um checkout no mesmo ciclo, então só entram assinaturas com o ciclo do item
    principal (ou da primeira assinatura extra, se o principal é pagamento único). O comprador marca na página de
    venda antes de abrir a Stripe; o servidor relê itens e preços do banco e tudo entra na mesma sessão (taxa da
    plataforma sobre o total; em modo assinatura, sobre cada fatura). O metadata leva `extras` (`p:<id>,c:<id>`).
    O webhook cria uma compra ou matrícula por item: itens de pagamento único ficam com o pagamento (reembolso total
    remove todos) e assinaturas ficam com a assinatura da sessão (cancelar remove só elas). Retentativas do webhook
    não duplicam acesso (uma linha por item e sessão).
  As vendas usam cobranças com destino, então o checkout acontece na conta da plataforma: o endpoint é do tipo
  **"Sua conta"** (não "Contas conectadas") e assina `checkout.session.completed`, `customer.subscription.deleted` e
  `account.updated`. As assinaturas de alunos levam `kind: creator_sale` e o webhook de planos as ignora.
- Vídeo (Mux): `MUX_WEBHOOK_SECRET` é obrigatório; sem ele `/api/mux/webhooks` responde 500 e nenhuma aula fica pronta.

No Stripe Dashboard → Webhooks, crie um endpoint apontando para:

`https://inboxy.braxentech.com/api/webhooks/stripe`

Eventos: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`.

Owners gerenciam plano em **Assinatura** (`/{orgSlug}/billing`). Quota de mensagens de saída/mês; ao estourar, conversas vão para a fila humana do Inbox (`open`) e o cliente recebe mensagem de transferência.

**Onboarding:** fora do modo piloto, o dono de uma empresa sem assinatura é redirecionado para `/billing?setup=required` até concluir o Stripe Checkout. Não há período de teste grátis configurado no código.

## Creating a New Organization

O caminho normal é o cadastro da própria empresa em `/signup`: o primeiro login cria a empresa via `ensureUserOrganization` e o onboarding pede o plano. O convite pelo `/admin` (master admin) continua disponível para criar uma empresa por ela.

Também existe uma API administrativa (protegida por `ADMIN_SECRET`) para criar a empresa com slug e nome definidos e mandar um magic link:

```bash
curl -X POST https://your-domain.vercel.app/api/admin/organizations \
  -H "Content-Type: application/json" \
  -H "x-admin-secret: YOUR_ADMIN_SECRET" \
  -d '{
    "name": "Clínica Exemplo",
    "slug": "clinica-exemplo",
    "ownerEmail": "owner@clinica.com"
  }'
```

If the owner already exists, the API updates their organization instead of failing.
The owner will receive a magic link email to access the dashboard.

## Loja do criador: editor da página

- **Rotas:** `/{org}/store` (visão geral: no ar/fora do ar, link, checklist, 7 dias, inscritos), `/editor/{org}`
  (editor em tela cheia), `/s/{slug}/preview` (prévia do editor, só admins, `noindex`). As rotas antigas
  `store/profile`, `store/content` e `store/theme` redirecionam para o editor.
- **Dados:** `organizations.store_page_draft` (rascunho, salvo a cada ~0,8 s de pausa) e `store_page` (publicada).
  Publicar também grava `store_theme`, `store_display_name`, `store_bio`, `store_photo_url` e `store_social_links`,
  que o portal do aluno e outras telas ainda leem. Sem `store_page`, a loja pública monta a página a partir de
  `store_blocks` e `store_sections` (`legacyToStorePage`), então nada muda até o criador publicar.
- **Duas abas:** salvar compara `store_page_draft_updated_at`; se outra aba salvou antes, o editor mostra
  "Alterada em outra aba" e pede para recarregar.
- **Descartar rascunho:** o botão Descartar apaga `store_page_draft`; a próxima abertura volta à versão publicada.
- **Captura de e-mail:** linhas em `store_subscribers` (única por empresa + e-mail); CSV em `/api/store/subscribers`.
- **Templates e imagens:** template novo = id em `SITE_TEMPLATES`, preset em `STORE_TEMPLATES`, paletas, linha em
  `TEMPLATE_TRAITS`, bloco `.cs--{id}` em `site.css` e miniatura em `public/store-templates/{id}.svg`
  (`tests/unit/lib/store-templates.test.ts` cobra tudo isso e o contraste das paletas). A capa do topo fica em
  `hero.props.coverUrl` (só https) com `coverPosition` (top, center, bottom).
- **Foto recortada:** `src/lib/cutout.ts` roda o MODNet no navegador do criador, sempre em WASM (em WebGPU o modelo
  devolveu máscaras erradas nos testes). O navegador baixa o modelo de `huggingface.co` na primeira vez; se esse
  domínio estiver bloqueado na rede do criador, o recorte falha com uma mensagem e ele pode usar outro layout. O
  recorte (WebP com transparência) vai para `store-images` e fica em `hero.props.cutoutUrl`.
- **IA na loja:** ligada em `store_page.assistant.enabled` (aba IA do editor). Publicar com ela ligada cria ou reativa
  o canal `web` (mantém a configuração de quem já usa o chat no próprio site) e grava `store_chat_enabled`. A cada
  resposta, `loadStoreAssistantContext` (`src/application/services/store-assistant.ts`) monta a base de
  conhecimento com o catálogo ativo e usa `storeAssistantPrompt` como instruções quando a empresa não escreveu as
  suas. As conversas caem no Inbox, que agora vale para os dois módulos (agentes inclusive); a cota de mensagens é a
  do plano (Vitrine 300, Vendas 1.000). IA "não responde" na loja: confira se o canal `web` está ativo, se a loja
  está ligada e se a página foi publicada depois de ligar a IA.
- **Analytics:** eventos PostHog `store_page_view`, `store_block_click` (por item da página) e `store_social_click`,
  lidos por `/api/store/analytics` (precisa de `POSTHOG_PERSONAL_API_KEY` e `POSTHOG_PROJECT_ID`).

## Monitoring

### Health Check
```bash
curl https://your-domain.vercel.app/api/health
# Checks: supabase, storage (buckets kb-documents, course-thumbnails, digital-products), env (modelo da IA)
# Production also checks cron_secret, encryption_key and email (Resend)
# Returns 200 { "status": "healthy", "checks": {...} } or 503 "degraded" (logged as a warning)
```
Point an uptime monitor (e.g. Better Stack, UptimeRobot) at `/api/health` and alert on non-200.

### Notificações (sino e e-mail)

Módulo único: regras em `src/lib/notifications.ts`, entrega em `src/application/services/notifications.ts`, disparo com
`emitNotification({ type, orgId, key, data })` (`src/workflows/start.ts`), que roda o workflow `notificationWorkflow`
fora do request (se o workflow não iniciar, entrega na hora). Nunca lança erro para quem chamou.

- **Quem recebe:** admins da empresa (dono e membros admin), no sino e por e-mail. Handoff: só quem recebeu a conversa.
  Canal desconectado, falha da IA e problemas no plano também vão por e-mail para `PLATFORM_ADMIN_EMAILS`.
- **Deduplicação:** uma linha por `dedupe_key` (`tipo:chave`), canal e destinatário (índice único). Retentativas da
  Stripe ou do workflow não mandam de novo; um e-mail que falhou é tentado de novo na próxima execução do mesmo evento.
- **Escala:** o workflow grava os avisos do sino e depois manda cada e-mail na sua própria etapa (em paralelo). Falha
  passageira do Resend (limite de envio, instabilidade, rede) tenta de novo só aquele e-mail, esperando 30 s, 1, 2, 4 e
  8 min (até 6 tentativas, coluna `attempts`). Endereço inválido não é tentado de novo.
- **Rajadas:** mais de 5 e-mails do mesmo tipo para a mesma pessoa em 1 hora → os seguintes ficam `skipped` com erro
  `throttled` (continuam no sino) e sai um resumo ao fim da hora ("Mais N vendas novas na última hora", linha
  `event_type = 'digest'`). Avisos do plano nunca são retidos.
- **Sino ao vivo:** Supabase Realtime na tabela `notifications` (RLS: só as linhas da própria pessoa); consulta a cada
  5 min como reserva.
- **Limpeza:** o cron diário (tarefa `notifications`) apaga avisos lidos e e-mails com mais de 90 dias, e tudo com mais
  de 180.
- **Auditoria:** `select event_type, channel, status, error, recipient_email, created_at from notifications where
  organization_id = '<org>' order by created_at desc;` — `payload` guarda só ids e valores (sem e-mail, telefone ou nome).
- **Preferências:** Configurações → Avisos por e-mail (`organizations.notification_email_prefs`). Plano com problema
  sempre vai por e-mail.
- **Onde cada evento nasce:** webhook Stripe Connect (venda, reembolso, matrícula), webhook de cobranças do chat
  (Asaas/Mercado Pago), webhook Stripe da assinatura (pagamento falhou, cancelada), `markChannelAuthFailed` e manutenção
  diária de canais, checagem diária de domínios, classificador de leads, `escalateUnprocessedMessage` (falha da IA).

### Alerta diário por e-mail
O cron diário (`/api/cron/workflows`) monta um resumo com a mesma fonte do painel **/admin → Saúde da operação** e
envia para cada e-mail de `PLATFORM_ADMIN_EMAILS` (Resend) quando há algo a fazer:
- **canais com erro** (`channel_connections.status = 'error'`: token expirado, acesso removido, renovação do Gmail/Instagram falhou), repetido todo dia até alguém reconectar;
- **clientes sem resposta** e **falhas** (`webhook_failures`) das últimas 24 horas.
Sem nada pendente, nenhum e-mail sai. Regras em `src/lib/ops-alert.ts`.

### Message processing (Vercel Workflow)
Inbound messages and KB uploads go through `EventBus` → `WorkflowEventBus` (`src/workflows/`), which starts durable runs:
1. Webhook persists message → `message.received` → `processMessageWorkflow`
2. One run at a time per conversation (`conversations.agent_lock_until`, waits up to ~7 min, longer than the lock's 330 s expiry), agent step with 2 retries
3. Failures after retries land in `webhook_failures` (DLQ) **and** the conversation goes to the human queue with an internal note (`escalateUnprocessedMessage`)

Workflows: `processMessageWorkflow`, `ingestKbDocumentWorkflow`, `classifyLeadWorkflow` (debounce of 30 min per conversation via a hook, max 6h), `silenceFollowupWorkflow` (started/woken after each AI reply; sleeps until `last_inbound_at + followup_idle_minutes`, re-checks the rules, sends one automatic nudge) and `manualFollowupWorkflow` (follow-ups scheduled by the AI; sleeps until `scheduled_at`, woken when the AI moves it). Rules live in `src/application/use-cases/dispatch-followups.ts`.
Vercel Cron (`vercel.json`, daily 09:00 UTC) calls `/api/cron/workflows` with `CRON_SECRET`: a safety-net sweep that sends any follow-up the workflows missed (e.g. a run lost during a deploy). Run it by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://inboxy.braxentech.com/api/cron/workflows`.

Local dev: `npm run dev` runs workflows in-process (local world). Inspect runs with `npx workflow web`.

### Follow-ups (operação)
Regras completas: README → "Follow-up automático". Resumo do que olhar:
- **Tabela `scheduled_followups`:** `type` (`silent_nudge` | `manual`), `status` (`pending` → `sent` | `cancelled` | `failed`),
  `scheduled_at`, `metadata.reason` (motivo dado pela IA).
- **Workflows:** `silenceFollowupWorkflow` (token `followup-silence:<conversationId>`) e `manualFollowupWorkflow`
  (token `followup-manual:<followupId>`). Um run por conversa/follow-up; um segundo início só acorda o que já existe.
- **Logs de envio pulado** (`send-followup-message`): `conversation locked`, `quota exceeded`, `outside 24h window`.
- **Varredura manual:** `curl -H "Authorization: Bearer $CRON_SECRET" https://inboxy.braxentech.com/api/cron/workflows`.

### Workflows dashboard
- Vercel → project → Observability → Workflows: runs, steps, retries and failures
- Failed messages go to `webhook_failures` table, shown in **/admin → Saúde da operação** (with channels in error and customers without an answer)

### Segurança (checklist)
- Supabase → Authentication → **Leaked password protection** ligado (feito no painel, não por migração).
- Funções `SECURITY DEFINER` e RPCs internas só executáveis pelo `service_role` (migração `00066_security_hardening.sql`).
- Ações do módulo Criador conferem que curso, módulo, aula e produto pertencem à empresa (`src/application/services/course-ownership.ts`).
- `npm audit`: sem críticos. Os altos que sobram vêm de ferramentas de desenvolvimento (`shadcn`, `@workflow/cli`, `@opentelemetry/sdk-node`) e pedem versão major.

### Stripe Billing (staging)
- Webhook de prod aponta para `inboxy.braxentech.com/api/webhooks/stripe` — **staging não recebe eventos**
- A página `/billing` sincroniza assinatura direto do Stripe ao carregar (fallback)
- Para sync automático no staging, adicione um segundo endpoint no Stripe Dashboard:
  `https://whatsapp-ai-agent-git-staging-tiago-rochas-projects-16ddf7f9.vercel.app/api/webhooks/stripe`
- Use um `STRIPE_WEBHOOK_SECRET` separado na branch `staging` (Preview)

### PostHog
- Product analytics, error tracking, session replay, **logs (OTLP)**, and AI observability
- Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` in Vercel (Preview + Production)
- Set `NEXT_PUBLIC_DEPLOYMENT_ENV` + `DEPLOYMENT_ENV`:
  - **Production:** `production`
  - **Preview (branch `staging`):** `staging`
- Dashboard: https://us.posthog.com/project/458321/
- **Logs:** filter by service `inboxy` (prod) or `inboxy-staging`, or attribute `deployment.environment`
- **Events/exceptions:** filter by property `deployment_environment`

## Troubleshooting

### Follow-up não saiu
1. A empresa está com o follow-up ligado (Agente de IA → Instruções → Como a IA atende)? Assinatura ativa e cota do mês disponível?
2. A conversa ainda está com a IA (`conversations.status = pending`)? Se um humano assumiu, respondeu ou fechou, os
   pendentes foram cancelados — esperado.
3. Passou de 24h desde a última mensagem do cliente? Então não sai mais (janela do WhatsApp).
4. Silêncio: o cliente respondeu depois da IA, ou a conversa já recebeu um follow-up automático? Então não sai — esperado.
5. Vercel → Workflows: o `silenceFollowupWorkflow`/`manualFollowupWorkflow` da conversa existe e está dormindo até o horário certo?
6. Ainda assim nada: rode a varredura manual (acima) e veja os logs `Follow-up skipped` / `Follow-up sweep completed`.

### Bot not responding
1. Check `/api/health` — is Supabase reachable?
2. Vercel → Observability → Workflows (`processMessageWorkflow`) — did the run start/fail? Retries are expected on transient AI errors.
3. Check `webhook_failures` table for DLQ entries
4. Integrações → the channel (WhatsApp/Telegram) must be **Conectado**
5. Empresa suspensa no `/admin`? A IA não responde para empresas suspensas ou removidas.
6. Check `conversations.status` — only `pending` runs the agent; `open` = human in the Inbox
7. WhatsApp: no webhook calls at all → confira na Meta a URL/verify token do card e a assinatura do campo `messages`
8. Stale lock: `conversations.processing_lock_until` expires after 60s; the job retries instead of dropping the message

### Duplicate messages
- System has triple idempotency: `external_message_id` UNIQUE, `processed_webhook_events`, and a workflow start token per message (`message.received:<id>`, kept 1 day)
- If duplicates still appear, check Vercel → Workflows for two runs of the same message

### Channel disconnected
Integrações → reconecte o canal (WhatsApp: confira token e app secret; Telegram: token do bot). Conversas desse canal param de receber respostas da IA enquanto ele estiver inativo.

### Google Agenda not booking
1. `calendar_connections` has a row for the org with `status = 'active'`, and the plan includes agenda (Professional, Business or pilot)
2. `status = 'error'` → Google refused the refresh token (revoked, password change, or app still in "Testing" with 7-day tokens); the admin reconnects in Integrações
3. No slots offered → check `working_hours`, `min_notice_minutes`, `capacity`, and "Fora do escritório" / "fechado" / "closed" events on the calendar, and the service's `capacity`
4. "Esse horário acabou de ser ocupado" → the calendar filled between offer and booking; the AI offers other times

### High token usage
- Check `usage_counters` table for per-org daily totals
- Documentos da base de conhecimento já são consultados por RAG (`lookup_knowledge`), então só os trechos relevantes entram no prompt. O **texto livre** acima de 20 mil caracteres é indexado sozinho ao salvar; se ainda vai inteiro, veja em `kb_documents` (`source = 'inline'`) se o documento está `ready` ou `failed`.
- O modelo padrão da plataforma está em `src/lib/agent-models.ts`. Empresas com alto volume podem usar a **IA própria** (Integrações), e aí os tokens saem da conta delas.

## Incident Response

### Painel "Saúde da operação" (/admin)
Primeiro lugar para olhar. Mostra os últimos 7 dias:
- **Clientes sem resposta:** mensagem do cliente sem nenhuma resposta (da IA ou de uma pessoa) há mais de 10 min, em conversa
  não encerrada. Uma por conversa, com link para o Inbox. Notas internas não contam como resposta.
- **Falhas registradas:** linhas abertas de `webhook_failures`, com a origem (`payload.source`), a empresa e o erro.
  Depois de tratar, clique em **Resolvida** (grava `resolved_at`).
O detalhe de cada erro (stack, contexto, `correlationId`) está no PostHog: Error tracking e Logs.

### O que acontece quando algo falha
| Falha | Comportamento |
|---|---|
| Banco ou workflow indisponível ao receber mensagem (WhatsApp, Telegram, chat do site) | O webhook responde 500 e o provedor reenvia. A mensagem já gravada é retomada sem contar uso duas vezes, e o evento só vira "processado" depois de a IA ser acionada. |
| IA com erro temporário (limite, timeout) | Até 3 tentativas. Na última, fila humana + nota + aviso ao cliente. |
| Erro inesperado no processamento (bug, configuração) | Depois das tentativas: `webhook_failures`, PostHog e fila humana com nota. |
| Envio da resposta falhou | 3 tentativas HTTP para rede e 5xx. Depois, fila humana e nota com a resposta não entregue. A IA não roda de novo, para não repetir agendamento ou cobrança. |
| Webhook de pagamento ou assinatura (Asaas, Stripe) com erro | O evento só fica marcado se o processamento terminar. Se falhar, a marca é desfeita, a rota responde 500 e o provedor reenvia (`runWebhookEventOnce`). |
| Pagamento confirmado mas o aviso na conversa falhou | O pedido continua pago; a falha aparece no painel como "Aviso de pagamento na conversa". |

### Failed webhook
Falhas ficam em `webhook_failures` (`payload.source` diz onde) e aparecem no painel. A Meta, o Telegram, o Asaas e o Stripe
reenviam webhooks que não recebem 2xx; o Inboxy deduplica pela tabela `processed_webhook_events`.
Se uma função morrer no meio (timeout) depois de marcar um evento de pagamento, a marca fica: reenvie o evento pelo painel do
provedor depois de apagar a linha do `event_id` em `processed_webhook_events`.

### Token/secret rotation
1. Generate new `ENCRYPTION_KEY`
2. Write a migration script to re-encrypt channel credentials (`channel_connections.config`) and `calendar_connections.refresh_token_enc`
3. Deploy with new key

### Conversation lock stuck
- Locks auto-expire after 60 seconds
- If needed, manually clear: `UPDATE conversations SET processing_lock_until = NULL WHERE id = '...'`

## Knowledge Base — upload + RAG

### Prerequisites
1. Migration `00013_kb_rag.sql` applied (`supabase db push`)
2. AI Gateway enabled for the Vercel team (embeddings via `openai/text-embedding-3-small`, 1024 dims; OIDC auth on Vercel, `AI_GATEWAY_API_KEY` locally)
3. Storage bucket `kb-documents` created by migration (private, 10 MB limit)
4. Workflow `ingestKbDocumentWorkflow` deployed (automatic)

### Supported file types
PDF, DOCX, TXT, MD, CSV — no images.

### Ingest stuck in `processing`
1. Check Vercel → Workflows for `ingestKbDocumentWorkflow` failures
2. Check AI Gateway usage/errors in the Vercel dashboard and that Supabase service role can read Storage
3. User can click **Retry** on failed documents in `/[orgSlug]/kb`

### Agent not using document content
1. Confirm document status is `ready` (not `pending`/`failed`)
2. Tool `lookup_knowledge` is auto-enabled only when ≥1 doc is `ready`
3. Check PostHog events `kb_document_ingested` / `kb_document_ingest_failed`

### Plan limits
| Plan | Max files | Max storage |
|------|-----------|-------------|
| free | 1 | 5 MB |
| agenda | 3 | 10 MB |
| starter | 5 | 25 MB |
| professional | 20 | 100 MB |
| business | 50 | 500 MB |

Fonte: `src/lib/kb-limits.ts`.

## Staging environment

| Layer | Production | Staging |
|-------|------------|---------|
| GitHub | `braxen-tech/inboxy` → `main` | `braxen-tech/inboxy` → `staging` |
| Vercel | `inboxy.braxentech.com` | `https://whatsapp-ai-agent-git-staging-tiago-rochas-projects-16ddf7f9.vercel.app` |
| Supabase | `zazrslirxeogfdwlbzwz` (ai-agent) | `cwlgroaygsiaumnfaqrn` (inboxy-staging) |
| Workflows | Production deployment | Preview deployment (automatic) |

### Vercel env vars (Preview → branch `staging` only)
- Supabase staging keys, separate `ENCRYPTION_KEY`, `NEXT_PUBLIC_APP_URL` (git-staging URL)

### Supabase staging auth
Redirect URLs configured on `inboxy-staging`: staging git URL, Vercel preview wildcard, `localhost:3000`.

### Password reset email (produção / staging hospedado)

O template em português fica versionado em `supabase/templates/recovery.html`. Para projetos **hospedados** (não só local):

1. **Supabase Dashboard** → **Authentication** → **Email Templates** → **Reset password**
2. **Subject:** `Redefinir sua senha — Inboxy`
3. Cole o HTML de `supabase/templates/recovery.html` (usa `{{ .ConfirmationURL }}` e `{{ .Email }}`)
4. **Authentication** → **URL Configuration**:
   - **Site URL (produção):** `https://inboxy.braxentech.com`
   - **Redirect URLs:**
   - `https://inboxy.braxentech.com/auth/callback`
   - `https://inboxy.braxentech.com/auth/callback?next=%2Freset-password`
   - URLs equivalentes de staging e `http://localhost:3000/auth/callback` para dev local

**Vercel (produção):** `NEXT_PUBLIC_APP_URL=https://inboxy.braxentech.com` — obrigatório para links de auth, webhooks e reset de senha. Redeploy após alterar.

Localmente, `supabase/config.toml` já aponta `[auth.email.template.recovery]` para esse arquivo; emails de teste aparecem no Inbucket (`supabase start`).

### Health check (staging)
```bash
curl https://whatsapp-ai-agent-git-staging-tiago-rochas-projects-16ddf7f9.vercel.app/api/health
```

## Modelos de IA (chave própria da empresa)
- Em Integrações → "IA própria", a empresa cola uma chave da OpenAI ou da Anthropic. A chave é validada pela
  API de listagem de modelos do provedor e guardada criptografada (`organizations.ai_api_key_enc`).
- O agente, o follow-up, o teste da base de conhecimento e a classificação de leads passam a usar a chave e o modelo
  da empresa. Se o provedor recusar a chave (401), ela é marcada como recusada e as conversas vão para a fila humana.
  Nunca caímos para a chave da plataforma, para não gastar tokens nossos.
- Lista de modelos:
  - `src/lib/ai-models.ts` → `CURATED_MODELS`: nomes, o recomendado e a ordem. **Revisar a cada lançamento de
    modelo novo** (Anthropic e OpenAI) e trocar o `recommended`.
  - Modelos novos aparecem sozinhos em "Outros modelos da sua conta" quando a empresa clica em "Atualizar modelos".
  - Filtro do que é modelo de chat: `filterLiveModels` (exclui áudio, imagem, embeddings, snapshots datados).
- Sem chave própria, nada muda: chave da plataforma (`ANTHROPIC_API_KEY`) e `organizations.model`.

## Modelos de IA da plataforma e cache
- Padrão: **Claude Sonnet 5.5** (`DEFAULT_AGENT_MODEL` em `src/lib/agent-models.ts`). Empresas sem chave própria
  que ainda têm Sonnet 4.6 ou Haiku 4.5 no banco rodam no 5.5 equivalente (`PLATFORM_MODEL_UPGRADES`); a migração
  `00059_platform_model_sonnet_5_5.sql` atualiza a coluna. Quem usa a própria chave mantém o modelo escolhido.
- A classificação de leads roda no Haiku 5.5 (`BACKGROUND_AGENT_MODEL`), mais barato.
- O agente e o follow-up usam esforço baixo (`effort: "low"`) nos modelos que pensam por padrão (`supportsEffort`):
  o pensamento é cobrado como saída.
- O AI Gateway tenta a Anthropic primeiro (`order: ["anthropic"]`), porque o cache de prompt é por provedor; se
  ela cair, o Gateway passa para Bedrock/Vertex e depois para `openai/gpt-5-mini`.
- **Métrica de cache:** `ai_metadata.cacheReadTokens` vem de `usage.inputTokenDetails.cacheReadTokens` (AI SDK 6).
  Até dez/2026 era lido de `providerMetadata.anthropic.cacheReadInputTokens`, que o `@ai-sdk/anthropic` v3 não
  preenche: por isso o histórico mostra 0 leituras mesmo com o cache funcionando (as gravações pequenas, de dezenas
  de tokens, depois de uma grande são o sinal de que a leitura acontecia). `inputTokens` inclui os tokens lidos
  do cache.
- Conferir: duas mensagens seguidas na mesma conversa (com menos de 5 minutos entre elas) → a segunda deve ter
  `cacheReadTokens` > 0.

## Registro de pagamentos (`payments`)

O gateway é a fonte de verdade; a tabela `payments` espelha as cobranças dele (uma linha por cobrança, chave
`provider + external_id`). Quem grava:
- Stripe: o webhook `/api/webhooks/stripe-connect` relê as cobranças recentes da conta conectada a cada
  `checkout.session.*`, `charge.*` e `invoice.paid`; o cron diário (`/api/cron/workflows`) relê os últimos 35 dias
  de cada conta; a primeira visita à home de uma empresa sem linhas traz o último ano.
- Asaas e Mercado Pago: `applyPaymentEvent` grava a cobrança do chat quando é paga ou reembolsada.

"Recebido" na home = bruto − reembolsos − taxas (Stripe + plataforma) das cobranças não falhas no período, o mesmo líquido que o saldo do Financeiro; o bruto aparece embaixo. Se um número parecer errado, compare
com o painel do gateway e rode o cron: ele corrige a partir do gateway.

## Domínio próprio das lojas (`store_domains`)

- **Como funciona:** a empresa digita o domínio em Minha página → Domínio próprio. O app chama a API da Vercel
  (`POST /v10/projects/{id}/domains`) e guarda em `store_domains` os registros DNS que a empresa precisa criar.
  "Verificar agora" e o cron diário (`/api/cron/workflows`, campo `domains`) chamam `verify` e `config` da Vercel; o
  status vira `active` quando a Vercel diz `verified` e `misconfigured: false` (HTTPS emitido).
- **Variáveis:** `VERCEL_DOMAINS_TOKEN` (token da conta com acesso ao time), `VERCEL_DOMAINS_PROJECT_ID`,
  `VERCEL_DOMAINS_TEAM_ID`. No staging, `VERCEL_DOMAINS_GIT_BRANCH=staging`.
- **Roteamento:** `src/middleware.ts` → `routeStoreDomain`. Host que não é da plataforma e está em `store_domains`
  serve a loja da raiz; `/portal`, `/login` e o painel voltam para o domínio da Inboxy. Cache do host por 1 minuto
  por instância (trocar ou remover domínio leva até 1 minuto para valer).
- **Domínio "em uso em outro serviço":** a Vercel recusou (409/403) porque o domínio está em outro projeto ou conta.
  A empresa precisa remover de lá. Se for nosso próprio projeto antigo, remova no painel da Vercel.
- **Empresa perdeu o plano:** o domínio para de servir a loja (redireciona para `/s/{slug}`) e o registro fica até a
  empresa remover. Para limpar à mão: remova o domínio no painel da Vercel e apague a linha de `store_domains`.

