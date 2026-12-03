# Chat no site (widget com script copiável)

> **Status (dez/2026):** entregue e em produção. Configuração em Integrações → Chat no site; operação no [runbook](../runbook.md#chat-do-site-widget).

## Objetivo
A empresa copia um `<script>` e cola em qualquer site (WordPress, Wix, Shopify, HTML).
Aparece um botão de chat no canto, e o visitante conversa com o mesmo agente de IA do WhatsApp e do Telegram:
tira dúvidas, agenda, recebe o link de pagamento, é transferido para um humano.
No Inboxy, a conversa aparece no Inbox como mais um canal ("Site").

## Como encaixa na arquitetura atual
O chat do site é **um terceiro canal**, no mesmo modelo dos outros dois:
- `channel_connections`: uma linha `channel = 'web'` por empresa, com a configuração do widget.
- `ingestInboundMessage`: já recebe `contactIdentifier`. O visitante vira o contato `web:<visitorId>`, como o Telegram usa o id do chat.
- `process-incoming-message`: roda a IA, ferramentas, handoff e cobrança **sem mudança**.
- `sendToConversation` → `MessagingChannel.send`:
  - O adaptador `WebChatAdapter` **não envia nada para fora**, porque a mensagem de saída já fica salva em `messages`.
  - O widget busca as mensagens novas.
  - Não há janela de 24h (essa regra só vale para o WhatsApp).

Diferença principal: em vez de um webhook vindo da Meta ou do Telegram, o widget chama uma **API pública nossa**.

## Etapa 1: canal e API pública

### Banco (migração aditiva)
- `channel_connections.channel` aceita `'web'`; `conversations.channel` também.
- Configuração do widget, em `config` (jsonb):
  - visual: `public_key`, `title`, `welcome_message`, `primary_color`, `position`;
  - `allowed_origins` (lista de domínios);
  - `ask_contact` (pedir nome/e-mail antes de começar: não, opcional ou obrigatório).
- Tabela `web_chat_sessions(id, connection_id, visitor_id, contact_id, conversation_id, token_hash, created_at, last_seen_at, user_agent, page_url)`.

### API pública `/api/widget/*` (fora do login, com CORS)
| Rota | O que faz |
|---|---|
| `GET /api/widget/config?key=<public_key>` | Visual e mensagem de boas-vindas. Sem nada sensível. |
| `POST /api/widget/session` | Cria ou retoma a sessão do visitante e devolve um token assinado. Retoma pelo `visitor_id` salvo no navegador. |
| `POST /api/widget/messages` | Mensagem do visitante (texto). Chama `ingestInboundMessage` e dispara a IA pelo Inngest, igual ao webhook dos outros canais. |
| `GET /api/widget/messages?after=<cursor>` | Mensagens novas da conversa: da IA, do atendente e do sistema. Notas internas **nunca** saem. |

### Segurança
- **Chaves:** a `public_key` só identifica a empresa. Cada visitante recebe um token de sessão (HMAC, guardado só como hash).
- **Origem:** checagem do `Origin` contra `allowed_origins`. Se a lista estiver vazia, aceita qualquer site, com um aviso na tela.
- **Rate limit:**
  - por sessão: X mensagens por minuto;
  - por IP: criação de sessões;
  - por empresa: teto diário que protege a cota de mensagens do plano.
- **Mensagens:** texto até 2.000 caracteres, sanitizado. Links que a IA envia saem clicáveis só se forem `https`.
- **Anti-abuso:** um campo escondido (honeypot) no formulário inicial. Turnstile fica opcional para depois, se aparecer spam.

### Tempo real
- V1 com **polling** (a cada 2 segundos com o chat aberto, 15 segundos minimizado) e cursor.
- É simples, funciona em qualquer hospedagem e não depende de abrir o Supabase Realtime para visitantes anônimos.
- Indicador "digitando…" enquanto a IA processa: a resposta do `POST` diz que a IA está respondendo.
- Depois, trocar por SSE se o volume pedir.

## Etapa 2: o widget

### Script
- Arquivo `public/widget.js`, pequeno (JS puro, sem React, alvo de ~15 KB gzip), servido com cache.
- Instalação:
  ```html
  <script src="https://inboxy.braxentech.com/widget.js" data-key="pk_..." async></script>
  ```
- O widget roda dentro de um **iframe** (`/widget/<public_key>`). Isso isola o CSS do site do cliente, e o script só desenha o botão e abre o iframe.
- `visitor_id` no `localStorage`: a conversa continua se o visitante voltar ao site.

### Interface do chat (dentro do iframe)
- Cabeçalho: nome e logo da empresa, e "Responde em instantes".
- Mensagens:
  - bolhas para cada mensagem;
  - links clicáveis; o link de pagamento vira um botão "Pagar";
  - formatação simples (negrito, listas).
- Formulário inicial opcional (nome, e-mail), conforme `ask_contact`.
- Quando a conversa passa para um humano, mostra "Você está falando com Ana".
- Responsivo: no celular, abre em tela cheia.
- Cores e posição vêm da configuração.

### API JS opcional
- `Inboxy.open()`, `Inboxy.identify({name, email})` (para sites com login).
- `Inboxy.setContext({page})` passa a página atual para a IA.

## Etapa 3: painel e Inbox
- **Integrações → card "Chat no site":**
  - ativar o canal;
  - personalizar título, cor, boas-vindas e posição, com **prévia ao vivo**;
  - domínios permitidos;
  - botão **"Copiar script"** e instruções para WordPress, Wix e Shopify.
- **Inbox:**
  - chip "Site" na lista e na conversa;
  - mostra de qual página o visitante veio;
  - responder, nota interna, Cobrar e Assumir funcionam iguais.
- **Leads:** visitante do site entra na tela de Leads com canal "Site". Se der o e-mail, ele já entra nas campanhas (com consentimento).

## O que funciona igual aos outros canais (sem código novo)
IA com as mesmas instruções e base de conhecimento, agendamento pelo Google Agenda, cobrança pelo chat, transferência
para humano, follow-up e limite de mensagens do plano.

## Fora desta versão
- Anexos e áudio.
- Aviso por e-mail quando o atendente responder com o visitante fora do site.
- Vários widgets por empresa (ex.: um por site).
- Remover a marca "Feito com Inboxy" (pode virar recurso de plano pago).

## Testes
- Unitários:
  - token de sessão (assinar e validar);
  - checagem de origem;
  - rate limit;
  - `GET messages` nunca devolve nota interna nem mensagem de outra conversa;
  - `WebChatAdapter.send`.
- Integração: sessão → mensagem → IA responde → o polling devolve a resposta → o atendente assume e responde.
- Manual: colar o script numa página HTML local e num site de teste em outro domínio, no desktop e no celular.

## Ordem sugerida e estimativa
1. Migração, `WebChatAdapter` e API pública (2 dias).
2. Widget: script, iframe e interface do chat (2 a 3 dias).
3. Card em Integrações com prévia e script, mais os ajustes no Inbox (1 a 2 dias).
