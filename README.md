# Inboxy

Atendimento com IA para pequenos negócios brasileiros (pet shop, clínica, salão, consultório).
Um agente de IA responde no WhatsApp, no Instagram Direct, no Messenger, por e-mail (Gmail), no Telegram e no chat do site, tira dúvidas pela base de conhecimento,
agenda, cobra por Pix, boleto ou cartão e passa para um humano quando precisa. Tudo cai num Inbox único,
e cada pessoa que conversou vira um lead organizado pela IA.

Produção: https://inboxy.braxentech.com · Operação do dia a dia: [`docs/runbook.md`](docs/runbook.md)

---

## Funcionalidades e por que existem

### 1. Canais de atendimento
| Canal | Como funciona | Por quê |
|---|---|---|
| **WhatsApp (Cloud API da Meta)** | Webhook em `/api/webhooks/channel/...`; credenciais por empresa em `channel_connections`, criptografadas. | É onde o cliente brasileiro está. Usamos a API oficial (não Evolution/Baileys) para não ter número banido. |
| **Telegram** | Bot por empresa; mesmo pipeline. | Canal grátis e sem janela de 24h. Bom para testar e para nichos. |
| **Instagram Direct** | A empresa cola o token do Instagram e a chave secreta do próprio app da Meta (API do Instagram com login do Instagram). Mesmo webhook do WhatsApp, assinado com o app secret. O token dura 60 dias e o cron diário renova toda semana. | Muito negócio pequeno (salão, estética, loja) recebe mais Direct do que WhatsApp. Contato `ig:<IGSID>`. Janela de 24h. |
| **Messenger** | Token da Página do Facebook + chave secreta do app; mesmo webhook. | Quem ainda atende pela Página do Facebook. Contato `fb:<PSID>`. Janela de 24h. |
| **E-mail (Gmail)** | Botão "Conectar Gmail" (OAuth, escopos `gmail.readonly` e `gmail.send`). O Gmail avisa e-mails novos da caixa de entrada por Pub/Sub em `/api/webhooks/gmail`; a resposta sai do endereço da empresa, na mesma conversa. Newsletters, promoções, notificações e "não responda" são ignorados. | Orçamentos e pedidos chegam por e-mail. Contato `email:<endereço>`. |
| **Chat no site** | A empresa cola `<script src=".../widget.js" data-key="pk_...">`. O widget roda num iframe e conversa com `/api/widget/*` por polling. | Captura o visitante que não chamaria no WhatsApp. O visitante vira contato `web:<sessão>`. |

Todos seguem a mesma porta, `MessagingChannel`. Um canal novo é só um adaptador, e a IA, o Inbox e a cobrança ficam iguais.

### 2. Agente de IA
- **Instruções e tom** definidos pela empresa (Agente de IA → Instruções).
- **Primeiros passos**: checklist para o admin (instruções da IA, testar, conectar canal, Google Agenda, equipe).
- **Início** (`/[org]/home`): painel do admin com o resultado dos últimos 7 ou 30 dias (conversas novas, respostas da
  IA, horários marcados, valor recebido, cobranças sem pagamento), conversas por dia, próximos horários, funil de leads
  e avisos (conversas esperando a equipe, canal com erro). O admin cai aqui depois de concluir os Primeiros passos;
  atendentes continuam caindo no Inbox. Os números vêm de `getHomeDashboard` (`src/application/services/home-dashboard.ts`). O "Recebido" lê o registro de pagamentos (`payments`), que espelha o gateway: webhooks da Stripe, do Asaas e do Mercado Pago gravam cada cobrança, o cron diário confere as contas Stripe dos últimos 35 dias, e a primeira visita à home traz o último ano.
  Enquanto faltar um passo obrigatório, o admin entra por essa tela. **Integrações fica travada** até a IA ter
  instruções (exceto para quem já tem um canal ativo), na tela e nas server actions de conectar canal.
- **Base de conhecimento:** texto livre e documentos (PDF, DOCX). Os documentos são quebrados em trechos,
  transformados em vetores (Vercel AI Gateway, `openai/text-embedding-3-small`) e consultados pela ferramenta `lookup_knowledge` (RAG):
  trechos de ~1.200 caracteres, até 4 por consulta e só acima de uma similaridade mínima, com busca exata dentro da empresa.
  O texto livre vai inteiro no prompt até 20 mil caracteres; acima disso também é indexado (documento oculto `source = 'inline'`)
  e, quando pronto, só o começo vai no prompt e o resto é consultado pela `lookup_knowledge` (`src/lib/inline-knowledge.ts`).
  *Por quê:* a IA só responde o que está na base e não inventa preço nem política.
- **Ferramentas** que a IA chama sozinha:
  - agendar (`check_calendar_availability`, `book_calendar_appointment`);
  - cobrar (`list_billable_services`, `create_payment_link`, `check_payment_status`);
  - passar para humano (`transfer_to_human`);
  - follow-up (`schedule_followup`);
  - salvar e-mail e consentimento (`save_contact_email`, `record_marketing_consent`).
- **Contexto longo:** janela de histórico e cache de prompt da Anthropic, para baixar custo e latência.
- **IA própria (BYOK):** a empresa pode colar a chave da OpenAI ou da Anthropic (Integrações) e escolher o modelo.
  O consumo vai para a conta dela. Sem chave, usamos a nossa (Anthropic, via Vercel AI Gateway com troca automática de provedor). Ver `src/lib/ai-models.ts`.
- **Processamento assíncrono (Vercel Workflow):** o webhook só grava a mensagem e emite `message.received`, e um job roda a IA.
  *Por quê:* o WhatsApp exige resposta rápida ao webhook, e o job tenta de novo em caso de falha, com trava por conversa
  (sem respostas duplicadas). Se tudo falhar, a conversa vai para a fila humana com uma nota. O cliente nunca fica sem resposta.

### 3. Inbox e handoff IA ↔ humano
- Inbox único com abas (fila, minhas, IA, encerradas), chip do canal e prévia.
- **Assumir / devolver para IA:** quando um humano assume, a IA para de responder naquela conversa.
- **Handoff pelo prompt:** a empresa define no prompt quando a IA transfere (ex.: "depois de agendar, diga que está pendente e passe para a equipe") e para quem.
- **E-mail de aviso:** a cada handoff, quem vai atender recebe um e-mail com o link da conversa (o membro atribuído ou, na fila "Não atribuídas", toda a equipe). Quando o admin usa **Atribuir a**, o membro escolhido também recebe.
- **Nota interna:** visível só para a equipe e nunca enviada ao cliente.
- **Cobrar:** o atendente gera um link de pagamento a partir da tabela de serviços.
- **Janela de 24h do WhatsApp** respeitada no envio.

### 4. Agendamento (Google Agenda)
A empresa conecta o Google Agenda em Integrações e define as regras: dias e horário de atendimento, duração, intervalo,
antecedência mínima e **vagas por horário** (ex.: 3 clientes no mesmo horário). Serviços podem ter duração e vagas
próprias (consulta = 1 cliente por horário, aula em grupo = 10).
A IA consulta os horários com vaga, pede o nome (e o e-mail, opcional, para o convite) e cria o evento na agenda.
*Por quê:* o Google Agenda é a **fonte de verdade**: cada evento com horário ocupa uma vaga, um evento "Fora do
escritório" ou com "fechado"/"closed" no título fecha o período (feriado, obra, férias), eventos de dia inteiro sem
essas palavras são ignorados, e o que a empresa marca ou apaga direto no Google já vale para a IA. O Inboxy guarda só as
regras (`calendar_connections`) e um registro dos agendamentos que fez (`appointments`).

### 5. Cobrança pelo chat (Asaas, Mercado Pago ou Stripe, com a chave da própria empresa)
- **Conexão:** em Integrações → Pagamentos pelo chat, a empresa cola a chave de API da conta dela (Asaas, Access Token do Mercado Pago ou chave restrita do Stripe). O Inboxy verifica a chave, guarda criptografada (AES-256, nunca mais exibida) e registra o webhook. O dinheiro cai direto na conta da empresa; o Inboxy não intermedeia nem cobra taxa. Com mais de um provedor, a empresa escolhe qual a IA usa.
- **Serviços e preços:** a empresa cadastra a **tabela de serviços** com preço fixo em **Produtos → Serviço** (a mesma tela tem as abas Curso, Mentoria e Produto digital; `/courses` e `/mentoring` redirecionam para ela). A IA escolhe o item e o servidor calcula o total, então **a IA nunca inventa valor**.
- **Regras de pagamento:** texto livre ("cobre antes de agendar") que entra no prompt com prioridade.
- **Confirmação:** o webhook confirma o pagamento.
  - Se a conversa está com a IA, ela continua ("[PAGAMENTO CONFIRMADO]").
  - Se está com um humano, ele recebe uma nota interna.
- **Provedores novos** (Pagar.me, Abacate Pay): é só um adaptador `PaymentProvider` novo.

### 6. Leads
- Tela **Leads** em dois modos: **Funil** (kanban, padrão) e **Tabela** (filtros e exportação CSV, admin).
- **Funil:** cada empresa nomeia e ordena as colunas (`lead_stages`, botão "Editar etapas", admin). As 5 etapas automáticas (`system_status`) podem ser renomeadas, não removidas: a IA e os pagamentos movem os leads entre elas. Etapas criadas pela empresa (ex.: "Proposta enviada") só a equipe move (`contacts.stage_id`); a classificação da IA não tira o lead de lá, mas um pagamento ou agendamento tira.
- **Cadastro no início (opcional):** em IA → Instruções, "Cadastrar o lead no começo da conversa" (`organizations.lead_capture`). A IA pede nome (e e-mail/telefone, se marcado) e chama `register_lead`.
- **Status por fatos:** cobrança aberta → *aguardando pagamento*; pagou ou agendou → *cliente*, que nunca é rebaixado;
  cobrança vencida → *perdido*.
- **Classificação pela IA:** 30 min depois da última mensagem (job `classify-lead`, com debounce), um modelo barato
  preenche status (*novo*, *interessado* ou *perdido*), interesses e um resumo de uma frase.
- **E-mail e consentimento (LGPD):** a IA salva o e-mail e, depois de agendar ou pagar, pergunta **uma vez** se o cliente
  quer novidades. Só um "sim" claro grava o consentimento.
- *Por quê:* é a base das campanhas por e-mail (próxima etapa, em [`docs/plans/leads-e-campanhas.md`](docs/plans/leads-e-campanhas.md)).

### 7. Follow-up automático
Retoma conversas paradas com uma mensagem escrita pela IA. Configuração em **Agente de IA → Instruções → Como a IA atende**
(`organizations.followup_enabled` e `followup_idle_minutes`). Tudo é disparado por evento (Vercel Workflow), sem
verificação periódica.

**Dois tipos:**

| | Follow-up por silêncio (`silent_nudge`) | Follow-up agendado pela IA (`manual`) |
|---|---|---|
| Quando nasce | Depois de cada resposta da IA | Quando a IA chama `schedule_followup` ("me chama amanhã às 10h") |
| Quando sai | `última mensagem do cliente + tempo de espera` | No horário pedido (`scheduled_at`) |
| Tempo | O tempo de espera da empresa: 30, 40, 50 min ou 1 a 12 h (padrão 1 h) | `delay_minutes` (mesmos valores) ou um horário exato |
| Quantos | **No máximo 1 por conversa** | 1 pendente por conversa: agendar de novo **move** o existente |
| Disponível | Com o follow-up ligado | A ferramenta `schedule_followup` só é dada à IA com o follow-up ligado |
| Workflow | `silenceFollowupWorkflow` | `manualFollowupWorkflow` |

**Regras conferidas na hora do envio** (se alguma falhar, nada é enviado):
1. A empresa está com o follow-up ligado, não está suspensa nem removida, e a assinatura está ativa.
2. A cota mensal de mensagens do plano não acabou.
3. A conversa está com a IA (fila do bot). Se um humano assumiu, respondeu ou fechou a conversa, os follow-ups
   pendentes são cancelados (`cancelPendingFollowups`).
4. Está dentro da **janela de 24h** desde a última mensagem do cliente (regra do WhatsApp; vale para todos os canais).
   A IA não consegue agendar para depois dessa janela.
5. Só para o de silêncio: a última mensagem da conversa é nossa (o cliente não respondeu) e a conversa ainda não
   recebeu follow-up automático.
6. Nenhuma outra resposta da IA está em andamento na conversa (trava por conversa).

**Como o tempo é contado:** cada nova resposta da IA acorda o workflow da conversa, que recalcula o horário a partir da
última mensagem do cliente. Se o cliente responder antes, o follow-up simplesmente não sai. Se a IA mudar o horário de
um follow-up agendado, o workflow acorda e passa a esperar o novo horário.

**Rede de segurança:** um Vercel Cron diário (`/api/cron/workflows`, 09:00 UTC) varre as mesmas regras e envia o que
tiver escapado, por exemplo um workflow perdido durante um deploy.

A mensagem é gerada pela IA com o histórico da conversa (e o motivo, no agendado), conta como mensagem enviada no uso
do plano e fica registrada em `scheduled_followups` (`pending` → `sent`, `cancelled` ou `failed`). Regras no código:
`src/application/use-cases/dispatch-followups.ts` e `send-followup-message.ts`.

### 8. Empresas, equipe e acesso
- **Acesso:** qualquer empresa cria a conta sozinha em `/signup` (ou `/login?mode=signup`) e escolhe um plano com
  cartão no onboarding. A equipe entra por convite da empresa, com papéis fixos: **dono**, **admin**, **agente** e
  **leitura** (vê o Inbox todo, não responde). Só o dono convida ou altera admins e cuida da assinatura.
  O número de pessoas segue o plano (o dono conta). O que cada papel pode fazer está num mapa único
  (`src/lib/permissions.ts`); cada server action pede uma permissão com `requireOrgPermission`. Clientes da empresa
  (alunos e compradores) usam só o portal e nunca são membros. Decisão: [ADR 011](docs/adr/011-rbac.md).
- **Auditoria:** convites, entrada na equipe, troca de papel, remoção, suspensão e reativação ficam no `audit_log`,
  que não aceita alteração nem exclusão.
- **Módulos por empresa:** `atendimento` (tudo acima) e `criador` (loja, cursos e mentorias para influenciadores:
  catálogo, produtos digitais, cursos com vídeo Mux, aulas ao vivo LiveKit, clientes e broadcasts por e-mail).
- **Master admin** (`/admin`, e-mails em `PLATFORM_ADMIN_EMAILS`): cria empresas, liga módulos, troca o plano,
  abre exceções ao plano (veja seção 9), suspende e remove. Em `/admin/users`: todas as pessoas (equipes, clientes e
  convites) com empresa, papel, último acesso e status; suspender e reativar a conta, reenviar convite e ver o histórico.
- **Formulários:** todos validam na tela e no servidor com o mesmo schema Zod (`src/lib/form-schemas.ts`,
  `src/lib/validation.ts`). Telefone, CPF/CNPJ (com dígito verificador), CEP e valores em R$ têm máscara
  (`src/lib/masks.ts`, componentes `MaskedTextField` e `MaskedInput`). Senha nova: mínimo de 8 caracteres.

### 9. Conexão com Claude, ChatGPT e outros apps (MCP)
- **Para quem:** plano Profissional ou superior (recurso `api_mcp`; exceção por empresa no /admin).
- **Chaves:** em Integrações → Claude, ChatGPT e outros apps, o admin cria chaves `ibx_…` (até 10). A chave aparece uma vez; o banco guarda só o SHA-256 (`api_keys`). Cada chave é "só consulta" ou "consulta e respostas" e pode ser revogada.
- **Servidor MCP:** `POST /api/mcp` (Streamable HTTP, sem sessão), autenticado por `Authorization: Bearer ibx_…`. Ferramentas: `list_leads`, `get_lead`, `list_conversations`, `get_conversation` e, com permissão de resposta, `send_message` e `add_internal_note`. Tudo filtrado pela empresa da chave.
- **Próximos passos:** login OAuth (para o diretório de conectores do Claude/ChatGPT), API REST e webhooks de saída sobre as mesmas chaves.

### 9.1. Assistente do painel
- **O que é:** uma IA para a equipe da empresa dentro do painel (botão ✨ na barra superior, ⌘J, ou "Perguntar ao assistente" no ⌘K). Ela consulta o cadastro (produtos, cursos, serviços, produtos do Stripe, cupons, vendas, leads, conversas, agenda, plano e integrações) e explica como fazer as coisas no painel. Também age: cria e ativa cupons, altera produtos, cursos e serviços, edita e publica a página da loja, muda as instruções da IA, move leads, responde uma conversa e manda e-mail para uma pessoa da base. Toda ação mostra um resumo e só roda depois que a pessoa clica em "Confirmar". Também está no editor do site (botão "Assistente").
- **Modelo e cota:** Claude Haiku 5.5 pelo AI Gateway, ou a chave própria da empresa. Perguntas por mês: Vitrine 30, Vendas e Atendimento 150, Completo 400, Business 1.000, teste grátis 30 (`ASSISTANT_QUOTAS` em `src/lib/assistant.ts`). Essa cota é separada das respostas aos clientes.
- **Rotas e dados:** `POST /api/assistant/[orgSlug]` (stream). O histórico fica em `assistant_threads` e `assistant_messages` (migrações 00088 e 00089), e cada pessoa vê só as próprias conversas.
- **Arquitetura e como adicionar uma skill:** [docs/adr/012-panel-assistant.md](docs/adr/012-panel-assistant.md).

### 10. Assinatura do Inboxy (como cobramos os clientes)
- **Recursos e planos:** cada recurso vendável existe uma vez no catálogo `src/lib/plan-features.ts`. Cada plano, em
  `src/lib/plans.ts`, lista os recursos que inclui (`includes`) e seus limites. Os cards de preço, a tabela de
  comparação (home e Assinatura) e os bloqueios do produto (ferramentas da IA, cobrança pelo chat, loja, usuários,
  cota) leem dali, então o que se vende é o que se libera. Mudar um recurso de plano = editar uma linha e fazer deploy.
- **Exceções por empresa** (`organizations.feature_overrides`): no `/admin` → editar empresa → "Exceções ao plano",
  cada recurso fica "Do plano", "Liberar" ou "Bloquear", e usuários e respostas de IA por mês podem ser trocados,
  com um motivo. Vale na hora, sem deploy, e fica no `audit_log`. No código, use `hasFeature` ou
  `resolveEntitlements` (já aplicam as exceções), nunca os campos do plano direto.
- **Planos** (o id interno entre parênteses). Não existe mais divisão entre empresa e criador: qualquer pessoa assina
  qualquer plano, e o painel mostra só o que o plano (mais as exceções) libera (`SECTION_FEATURES` em `src/lib/authz.ts`).

  | Plano | Preço/mês | Respostas de IA | Usuários | O que inclui |
  |---|---|---|---|---|
  | Vitrine (`creator_store`) | R$ 29 | 300 | 1 | Página da loja (link na bio), chat do site, Inbox, base de conhecimento, Leads |
  | Vendas (`creator_courses`) | R$ 79 | 1.000 | 2 | Vitrine + produtos digitais, mentorias, e-mails para a base, domínio próprio |
  | Atendimento (`starter`) | R$ 197 | 1.000 | 2 | Canais (WhatsApp, Instagram, Telegram...), Inbox, Google Agenda, base de conhecimento, follow-up, Leads |
  | Completo (`professional`) | R$ 397 | 2.500 | 5 | Tudo: + cursos, aulas ao vivo, cobrança pelo chat, loja no chat, API/MCP. R$ 30/mês de vídeo incluso |
  | Negócio (`business`) | R$ 797 | 5.000 | 15 | Tudo + suporte prioritário e onboarding assistido. R$ 100/mês de vídeo incluso |

  `agenda` e `byok` continuam válidos para quem já tem, mas não são vendidos (`LEGACY_PLAN_IDS`). Preços na Stripe com
  lookup key `inboxy_{plano}_{monthly|annual}`. As empresas que existiam antes dos planos novos foram para o Negócio
  (migração `00079`; quem paga pela Stripe recebe tudo como exceção, editável no `/admin`).
- **Consumo** (`/{org}/usage`): mostra a previsão da próxima fatura, as respostas de IA e o vídeo do mês.
  - Vídeo é cobrado pelo uso, com o crédito do plano descontado: armazenamento (minutos guardados), visualizações
    (minutos assistidos, relatório de entrega do Mux) e aulas ao vivo (LiveKit). Preço = custo do provedor em US$ ×
    `USAGE_USD_BRL` × `USAGE_MARGIN` (`src/lib/usage-billing.ts`). O cron diário grava o uso em `video_usage_records`.
  - IA além do plano: desligado por padrão (as conversas vão para a equipe). A empresa pode ligar, com teto mensal
    opcional; cada resposta extra custa `AI_EXTRA_REPLY_BRL`. Nunca no período de teste.
  - Nos dias 1 a 3, o cron lança o extra do mês anterior como item na próxima fatura da Stripe (`usage_charges`), só
    com `USAGE_BILLING_ENABLED=true`.
- **Clientes** (`/{org}/customers`): quem comprou ou se inscreveu na página, numa lista só, com KPIs, filtros e
  exportação CSV, e a aba Campanhas. A campanha (`/broadcasts/new`) escolhe o público (todos, clientes,
  inscritos, quem comprou um item), pode destacar um produto ou curso (card com preço e botão), tem prévia e envio de
  teste, sai agora ou numa data marcada (o workflow dorme até a hora; mudar a data ou cancelar acorda o run), sai por workflow (`src/workflows/broadcast.ts`) em
  nome da empresa e com link de descadastro (`/api/store/unsubscribe`, tabela `email_unsubscribes`).

  **Site do criador** (`/s/{slug}`), em 11 templates (`SITE_TEMPLATES` em `src/lib/store-theme.ts`): Editorial,
  Noite, Estúdio, Minimal, Revista, Pôster, Sereno, Código, Atelier, Gradiente e Links (link na bio: uma coluna para o
  celular, com cada produto e link como um botão grande; trait `bio`). Cada um muda a estrutura, não só as
  cores (`TEMPLATE_TRAITS`: layout automático das ofertas, granulado, faixa de produtos; estilos `.cs--{id}` em
  `site.css`). Imagens têm lugares fixos: a foto do criador e uma capa opcional no topo, com três layouts (imagem ao
  lado, centralizado com a capa em faixa, capa ocupando o topo) e a escolha da parte visível do corte. O layout
  **Foto recortada** remove o fundo da foto do criador no próprio navegador (transformers.js + modelo MODNet,
  Apache-2.0, ~25 MB baixados uma vez do Hugging Face; a foto não vai para nenhum serviço de IA) e guarda só o recorte.
  Uploads de imagem da loja: `/api/store/upload-image` (URL assinada no bucket público `store-images`, 5 MB).
  **IA na loja** (aba IA do editor, `store_page.assistant`): o chat do site aparece nas páginas da loja, a IA conhece o
  catálogo vivo (cursos com módulos e aulas, produtos, agendamentos, FAQ, garantia; preço e link de compra sempre do
  banco) e pode abrir sozinha depois de alguns segundos, com som opcional (no celular, um balão). Criadores também
  têm Conversas (Inbox) e agentes humanos; nas Integrações, só a IA na loja, e WhatsApp, Instagram, Messenger e
  Telegram aparecem como "Em breve". Usa Lenis +
  GSAP (`use-creator-motion.ts`): rolagem suave, âncoras com o recuo do menu, carrosséis internos com rolagem nativa,
  barra de progresso, menu que some ao descer e volta ao subir, "Voltar ao topo", títulos com SplitText em máscara,
  entradas em lote (ScrollTrigger.batch), inclinação que segue a velocidade e botões magnéticos (só mouse). Nada se
  move com `prefers-reduced-motion` nem no editor. Sem 3D. A home é uma lista de seções prontas (topo, ofertas, sobre,
  depoimentos, FAQ, vídeo, links, chamada final, captura de e-mail), montada no **editor da página** (`/editor/{slug}`):
  prévia ao vivo em iframe (`/s/{slug}/preview`, só para admins), clique na prévia para editar, arrastar para
  reordenar, desfazer, rascunho salvo sozinho (`organizations.store_page_draft`) e botão Publicar
  (`organizations.store_page`). Loja sem página publicada continua lendo o formato antigo (`store_blocks`,
  `store_sections`). Ofertas usam sempre o preço do catálogo. E-mails da captura ficam em `store_subscribers`
  (Minha Loja → Visão geral, com CSV). **Domínio próprio** (`custom_domain`, planos com vendas; Minha página → Domínio próprio): a empresa
  conecta `loja.suamarca.com.br`, o domínio é adicionado ao projeto da Vercel pela API e a tela mostra os registros
  DNS (A no domínio raiz, CNAME no subdomínio e o TXT quando a Vercel pede). Quando fica ativo, a loja é servida da
  raiz desse domínio (o `middleware` reescreve `/` → `/s/{slug}`), `/s/{slug}` redireciona para ele (308), canonical,
  sitemap, `robots.txt` e a volta do checkout usam o domínio. Tabela `store_domains`; o cron diário reconfere. Venda de produto `/s/{slug}/p/{id}`; venda de curso
  `/s/{slug}/c/{id}` com grade e aula grátis; `/s/{slug}/obrigado` depois do pagamento; `?cancelado=1` quando o
  comprador desiste. O chat do site (`/widget.js`) aparece quando a loja liga o chat e o canal web está ativo.

  Anual: paga 10 meses, leva 12. A transferência da IA para humano e os Leads (com exportação) existem em todos os
  planos. A home mostra os cards e, em "Comparar todos os recursos", a tabela completa.
- **Trial de 14 dias com cartão**, uma vez por empresa (`trial_started_at`), com 300 respostas de IA durante o
  trial (sem limite no Conecte sua IA). "Assinar agora" encerra o trial e libera o plano completo.
- **Cadastro:** criar conta → `/onboarding` (nome, segmento e WhatsApp da empresa; o segmento preenche um modelo de
  instruções) → escolha do plano → Stripe Checkout → `/{empresa}/getting-started?welcome=1`. Um plano escolhido na
  landing (`/login?plan=professional`) fica num cookie e vem marcado.
- **Sem plano, nada funciona:** o middleware manda o dono para `/onboarding` e os membros para Assinatura
  ("assinatura pendente"); a IA não responde.
- **Ao estourar a cota**, a conversa vai para humano e a empresa recebe aviso. No Conecte sua IA sem chave válida,
  idem.
- **Checkout pela Stripe**: o preço é achado pela lookup key `inboxy_{plano}_{monthly|annual}` (ou por
  `STRIPE_PRICE_ID_{PLANO}` / `STRIPE_PRICE_ID_{PLANO}_ANNUAL`, se definidos). Troca de plano, cartão e cancelamento
  pelo portal do Stripe ("Gerenciar assinatura"). Uma página de Assinatura aberta antes de um deploy recarrega
  sozinha ao escolher um plano (a ação antiga deixa de existir).
- **E-mails do trial** (Resend): boas-vindas, lembrete no dia 3 se não houver canal, resumo do dia 7 (workflow
  `src/workflows/trial-emails.ts`) e aviso 3 dias antes da cobrança (`customer.subscription.trial_will_end`).
- **Notificações** (sino no topo + e-mail): venda nova, reembolso, novo aluno, lead interessado, conversa para
  atendimento humano, canal desconectado, falha da IA, domínio ativo ou com erro, pagamento do plano falhou e plano
  cancelado. Vão para os admins da empresa (o handoff vai para quem recebeu a conversa); canal, falha da IA e plano
  também por e-mail para `PLATFORM_ADMIN_EMAILS`. Cada empresa escolhe em Configurações quais chegam por e-mail.
  Tudo fica registrado na tabela `notifications` (enviado, falhou, pulado). Detalhes no runbook.
- **Modo piloto** (`INBOXY_PILOT_MODE=true`): legado; para encerrar o piloto, veja o runbook.

---

## E-mails (React Email + Resend)

Todos os e-mails usam um quadro único (`src/emails/`): cabeçalho azul com a marca, faixa amarela, cartão branco e rodapé com a Braxen Tech, o endereço (`EMAIL_POSTAL_ADDRESS`) e o link de preferências (ou de descadastro, nas campanhas). Cores e fontes vêm de `docs/design-system/tokens.json` (`src/emails/theme.ts`). Cada e-mail sai com HTML e versão em texto puro.

| Pasta | O que tem |
|-------|-----------|
| `src/emails/components.tsx` | `EmailLayout`, `Title`, `CtaButton`, `Callout`, `InfoCard`, `Steps`, `Stat` |
| `src/emails/templates/` | Um template por tipo: notificação, handoff, trial, convite, compra/matrícula, venda na loja, alerta de operação, live, campanha e Supabase Auth |
| `src/emails/builders.tsx` | Funções do servidor que devolvem `{ subject, html, text }` (só importe no servidor, nunca no middleware nem em client components) |
| `src/emails/purchase-delivery.tsx` | Compra/matrícula e venda na loja, em pt ou en (mensagens `purchaseEmail` do next-intl) |
| `src/emails/preview/` | Dados de exemplo para o preview |

Idiomas: compra, matrícula, venda na loja e live seguem o idioma do comprador/da conta (pt e en, via next-intl). Os e-mails da plataforma (convite, trial, notificações, alertas e Supabase Auth) são em português do Brasil.

**Preview local:** `npm run email:dev` abre o preview do React Email em http://localhost:3010, com visão desktop/mobile, código-fonte HTML, texto puro e verificação de compatibilidade com Gmail, Outlook e Apple Mail.

**E-mails do Supabase Auth** (confirmação, link mágico, redefinição de senha, convite, troca de e-mail, código): os HTMLs ficam em `supabase/templates/` e são gerados dos mesmos componentes com `npm run email:build-auth` (mantém `{{ .ConfirmationURL }}` etc.; os assuntos ficam em `supabase/templates/subjects.json`). Um teste falha se os arquivos ficarem desatualizados. Não usamos o Send Email Hook: ele colocaria uma rota nossa no caminho de todo login e cadastro (se cair, ninguém entra), sem ganho porque o texto é fixo em pt-BR. Para aplicar num projeto: Dashboard → Authentication → Emails, ou `PATCH /v1/projects/{ref}/config/auth` da Management API (`mailer_templates_<tipo>_content`, `mailer_subjects_<tipo>`).

**Envio em volume:** campanhas e o aviso de live saem por workflow (`src/workflows/`), em lotes de 100 pelo endpoint batch do Resend, com chave de idempotência (uma repetição do passo não duplica e-mails).

## Arquitetura em 1 minuto
- **Next.js 16** (App Router, Server Actions) + **MUI v9** no painel, hospedado na **Vercel**.
- **Supabase** (Postgres + Auth + Storage). Migrações em `supabase/migrations/`, numeradas e só aditivas.
- **Portas e adaptadores** (`src/domain/ports` → `src/infrastructure/adapters`): canal, IA, calendário, pagamentos,
  embeddings e segredos. Trocar fornecedor = trocar adaptador ([ADR-001](docs/adr/001-ports-and-adapters.md)).
- **Vercel Workflow** para tudo que é assíncrono ([ADR-008](docs/adr/008-vercel-workflow.md)): `processMessageWorkflow`,
  `ingestKbDocumentWorkflow`, `silenceFollowupWorkflow`, `manualFollowupWorkflow` e `classifyLeadWorkflow` (`src/workflows/`).
- **Segredos de terceiros** (tokens da Meta, Google Agenda, Asaas, chave de IA da empresa) ficam criptografados com AES-GCM
  (`ENCRYPTION_KEY`) e nunca voltam para o navegador.

```
WhatsApp / Telegram / Site ──► webhook / API pública ──► grava mensagem ──► Workflow
                                                                         │
                                  ┌──────────────────────────────────────┘
                                  ▼
                       IA (Claude ou chave da empresa) + ferramentas
                       (KB/AI Gateway · Google Agenda · Asaas · handoff · follow-up · leads)
                                  │
                                  ▼
                       resposta pelo mesmo canal ──► Inbox / Leads
```

---

## O que precisa estar funcionando em produção

### Serviços externos
| Serviço | Para quê | Se cair ou faltar |
|---|---|---|
| **Supabase** | Banco, login, arquivos da base de conhecimento | Tudo para. |
| **Vercel** | Hospeda o app, os webhooks e a API do widget; Workflow roda a IA, a ingestão de documentos, o follow-up e a classificação de leads; Cron diário | Tudo para. |
| **Vercel AI Gateway** | Modelo da IA da plataforma (Claude, com troca automática para outro provedor) e embeddings da base de conhecimento. Autentica sozinho na Vercel (OIDC) | Upload de documentos trava em *processing* e o `lookup_knowledge` não acha nada. O texto livre continua funcionando. |
| **Meta (WhatsApp Cloud API)** | Receber e enviar WhatsApp | Canal WhatsApp para. App Meta e webhook verificados ([ADR-005](docs/adr/005-meta-developer-app-setup.md)). |
| **Telegram Bot API** | Canal Telegram | Canal Telegram para. |
| **Meta (Instagram / Messenger)** | Direct e Messenger, com o app da Meta de cada empresa | Só o canal daquela empresa para. Token expirado ou revogado: reconectar no card. |
| **Gmail API + Pub/Sub** | Canal de e-mail | Sem `GMAIL_PUBSUB_TOPIC` o card mostra "não disponível". Se o Pub/Sub cair, os e-mails não chegam até voltar (o histórico do Gmail é lido do último ponto). |
| **Google Agenda** | Agenda da empresa | A IA não agenda e passa para um humano. Se o Google recusar o acesso, o card pede para reconectar. |
| **Asaas / Mercado Pago / Stripe** | Cobrança pelo chat, com a chave de cada empresa | Nada a configurar na plataforma: o modo (teste ou produção) vem da chave. |
| **Stripe** | Assinatura do Inboxy (planos) e loja do módulo Criador | Sem checkout de plano novo. |
| **Resend** | E-mails: convites, redefinição de senha, avisos de cota e broadcasts | Convites e avisos não saem. O código só registra um aviso no log. Domínio de envio já verificado. |
| **PostHog** | Analytics e traces da IA (tokens, custo e latência; sem o texto das conversas, em modo de privacidade) | Nada quebra; perde-se visibilidade. |
| **Mux / LiveKit** | Vídeo de cursos e aulas ao vivo (módulo Criador) | Só o módulo Criador é afetado. |

### Variáveis de ambiente (Vercel → Production)
Modelo completo em [`.env.example`](.env.example). Obrigatórias para o atendimento funcionar:

| Variável | Para quê |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase |
| `NEXT_PUBLIC_APP_URL` | Links de e-mail, webhooks, o script do widget, metadata, `robots.txt` e `sitemap.xml` (`https://inboxy.braxentech.com`) |
| `ENCRYPTION_KEY` | 64 caracteres hex. Criptografa credenciais. **Nunca trocar sem migrar os dados.** |
| `CRON_SECRET` | Autentica o Vercel Cron em `/api/cron/workflows` |
| `ANTHROPIC_API_KEY` | IA da plataforma só sem o AI Gateway (desenvolvimento local) |
| `AI_GATEWAY_API_KEY` | AI Gateway em desenvolvimento local (na Vercel usa OIDC) |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | E-mails (`RESEND_DOMAIN` é opcional) |
| `EMAIL_POSTAL_ADDRESS` | Opcional: endereço postal que aparece no rodapé de todos os e-mails |
| `PLATFORM_ADMIN_EMAILS` | Quem acessa `/admin` |

Por funcionalidade:

| Variável | Funcionalidade |
|---|---|
| `ASAAS_API_KEY`, `ASAAS_API_BASE_URL` | Só a assinatura do Inboxy via Asaas (a cobrança pelo chat usa a chave de cada empresa) |
| `ASAAS_BILLING_WEBHOOK_SECRET` | Webhook de cobrança da assinatura via Asaas |
| `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_*` (opcional: o preço é achado pela lookup key), `STRIPE_PLATFORM_FEE_PERCENT` | Planos do Inboxy e loja do Criador |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cliente OAuth do Google Cloud (o mesmo do login com Google) para conectar o Google Agenda e o Gmail |
| `GMAIL_PUBSUB_TOPIC`, `GMAIL_PUSH_TOKEN` | Canal de e-mail: tópico do Pub/Sub (`projects/<projeto>/topics/<nome>`) e o segredo que vai na URL da assinatura push |
| `INBOXY_PILOT_MODE` | Piloto gratuito |
| `CREATOR_MARKETING_ENABLED` | Página pública `/creators` |
| `NEXT_PUBLIC_POSTHOG_KEY` | Opcional: PostHog no navegador (eventos, page views e gravação de sessão com campos mascarados), via o proxy `/ingest`. Só inicia depois do aceite de cookies (aviso no site, no login e nas lojas; chave `inboxy_consent` no navegador), em `src/lib/posthog-browser.ts`. Sem aceite, nada é enviado, nem no painel. A telemetria do servidor não depende disso |
| `NEXT_PUBLIC_META_PIXEL_ID` | Opcional: Pixel da Meta nas páginas públicas (só carrega com o aceite de cookies). Eventos: `PageView`, `Lead` (clique em criar conta), `CompleteRegistration` (cadastro) e `StartTrial` (volta do checkout). A campanha da primeira visita (UTM, `fbclid`, `gclid`) vai para `organizations.signup_attribution` |
| `USAGE_USD_BRL`, `USAGE_MARGIN`, `AI_EXTRA_REPLY_BRL` | Opcionais: câmbio (padrão 5,6), margem sobre o custo do vídeo (padrão 2) e preço da resposta extra de IA (padrão R$ 0,15) |
| `USAGE_BILLING_ENABLED` | `true` para lançar o consumo extra na fatura da Stripe. Sem ela, a tela de Consumo mostra os valores, mas nada é cobrado |
| `ADMIN_SECRET` | Header `x-admin-secret` da API `/api/admin/organizations` |
| `META_GRAPH_API_VERSION` | Opcional: versão da Graph API da Meta. Token, app secret e verify token do WhatsApp são **por conexão**, informados no card do canal em Integrações, e não variáveis de ambiente. |
| `NEXT_PUBLIC_POSTHOG_*`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | Observabilidade |
| `VERCEL_DOMAINS_TOKEN`, `VERCEL_DOMAINS_PROJECT_ID`, `VERCEL_DOMAINS_TEAM_ID`, `VERCEL_DOMAINS_GIT_BRANCH` | Domínio próprio das lojas: token da Vercel com acesso ao time, ID do projeto e do time. `VERCEL_DOMAINS_GIT_BRANCH` só no staging (`staging`), para os domínios de teste apontarem para essa branch. Sem token e projeto, a tela de domínio avisa que não está disponível |
| `MUX_*`, `LIVEKIT_*` | Módulo Criador (vídeo). `MUX_WEBHOOK_SECRET` é obrigatório: sem ele o webhook do Mux recusa tudo |
| `DEPLOYMENT_ENV`, `NEXT_PUBLIC_DEPLOYMENT_ENV` | Rótulo do ambiente nos logs |
| `RESEND_WEBHOOK_SECRET`, `UNSUBSCRIBE_SIGNING_SECRET` | **Futuras:** campanhas por e-mail (etapa 2 de Leads) |

### Checklist depois de cada deploy
1. Migrações novas aplicadas no Supabase de produção **antes** do push.
2. `GET /api/health` devolve `healthy`.
3. Vercel → Workflows: depois da mensagem de teste, aparecem `processMessageWorkflow` e `silenceFollowupWorkflow`.
4. Mandar uma mensagem de teste (Telegram ou chat do site) e ver a resposta da IA e a conversa no Inbox.

---

## Testes E2E

Suíte Playwright em `e2e/` (fora do `npm test`), só contra staging ou app local. `npm run e2e` (completo),
`npm run e2e:smoke` (curto), `npm run e2e:sweep` (limpa resíduos). Cada execução cria contas com prefixo único
e as apaga no fim. Configuração, segredos e estrutura: [e2e/README.md](e2e/README.md).

## Rodar localmente

```bash
cp .env.example .env.local   # preencha as chaves
npm install
npm run dev                  # Next.js; os workflows rodam localmente
npx workflow web             # painel local dos workflows
```

Testes e checagens:

```bash
npx vitest run
npx tsc --noEmit
npx next build
```

Ambiente de staging: Supabase separado (`cwlgroaygsiaumnfaqrn`, hoje pausado) e branch `staging`. Ver o runbook.

## Mapa do código
| Pasta | Conteúdo |
|---|---|
| `src/app/(dashboard)/[orgSlug]/` | Telas do painel: inbox, leads, agent, integrations, team, billing, payments… |
| `src/app/api/` | Webhooks (canais, Asaas, Stripe), API pública do widget, cron, health |
| `src/app/widget/`, `public/widget.js` | Chat no site |
| `src/application/` | Casos de uso e serviços (processar mensagem, cobrança, leads, inbox…) |
| `src/domain/` | Entidades e portas (interfaces) |
| `src/infrastructure/` | Adaptadores (Meta, Telegram, web, Claude/OpenAI, Google Agenda, Asaas, AI Gateway), ferramentas da IA e repositórios |
| `src/workflows/` | Jobs assíncronos (Vercel Workflow) |
| `src/lib/` | Regras puras e utilitários (planos, modelos de IA, leads, CSV…) |
| `supabase/migrations/` | Esquema do banco |
| `docs/` | Runbook, ADRs e planos de funcionalidades |
