# Revisão: fluxo de lead e cliente

Dezembro de 2026. Cobre como uma pessoa entra no Inboxy, como vira cliente e onde aparece no painel.

## Resumo

Hoje existem **dois cadastros de pessoas que não se conhecem**:

| | **Leads** (`contacts`) | **Clientes** (calculado na hora) |
|---|---|---|
| Quem entra | quem conversa em algum canal | quem compra na loja ou deixa o e-mail na página |
| Chave | identificador do canal em `contacts.phone` (telefone, `tg:…`, `ig:…`, `fb:…`, `web:…`, `email:…`) | e-mail (minúsculo) |
| "Cliente" quer dizer | pagou uma cobrança do chat **ou** agendou um horário | tem compra de produto ou matrícula em curso/mentoria |
| Descadastro | `contacts.email_consent` / `unsubscribed_at` | `email_unsubscribes` |
| Tela | `/leads` (funil e tabela) | `/customers` (Pessoas e Campanhas) |

A mesma pessoa que conversa no WhatsApp e compra pela loja aparece como um lead (talvez "Interessado") e, em
outra tela, como cliente, sem ligação entre os dois.

## Fluxo atual

```mermaid
flowchart LR
  subgraph Canais
    WA[WhatsApp] & IG[Instagram] & FB[Messenger] & TG[Telegram] & GM[Gmail] & WEB[Chat do site]
  end
  Canais -->|ingestInboundMessage| C[(contacts\n1 por canal)]
  C --> CV[(conversations)]
  CV -->|IA classifica| ST[lead_status\nnovo/interessado/perdido]
  CV -->|cobrança no chat| O[(orders)]
  O -->|pago| ST2[lead_status = cliente]
  CV -->|agendamento| ST2

  F[Formulário da página /s/slug] --> SS[(store_subscribers)]
  L[Checkout da loja\nStripe Connect / Asaas] --> P[(digital_product_purchases\ncourse_enrollments)]
  O -.->|produto/curso vendido no chat| P

  C --> LEADS[/Tela Leads/]
  SS & P --> CLI[/Tela Clientes/]
```

### Por origem

| Origem | Registro criado | Evita duplicata por | Junta canais? | Origem gravada |
|---|---|---|---|---|
| WhatsApp | `contacts` (phone = número) + `conversations` | `(organization_id, phone)` único | não | `conversations.channel`; `metadata.whatsapp_wa_id` |
| Instagram / Messenger | `contacts` (`ig:` / `fb:` + id) | idem | não | prefixo + `metadata` |
| Telegram | `contacts` (telefone se compartilhado, senão `tg:` + id) | idem | só se o usuário compartilhar o telefone e ele bater com o do WhatsApp | prefixo |
| Gmail | `contacts` (`email:` + endereço, `email` preenchido) | idem | não (um lead do WhatsApp com o mesmo e-mail continua separado) | prefixo |
| Chat do site | `contacts` (`web:` + sessão) | idem, por sessão do navegador | não | prefixo |
| IA (`register_lead`) | atualiza o contato: nome, e-mail, `metadata.lead_phone` | — | não usa o telefone/e-mail informado para achar outro contato | `metadata.lead_registered_at` |
| Formulário "captura de e-mail" da página | `store_subscribers` | `(organization_id, email)` | não vira lead | nenhuma (só `created_at`) |
| Checkout da loja (Stripe Connect, Asaas) | `digital_product_purchases` / `course_enrollments` (+ `users` end_user no acesso) | sessão do Stripe por item; pagamento Asaas | junta por e-mail só na tela Clientes | nenhuma atribuição de canal/campanha |
| Cobrança no chat (Asaas, Mercado Pago) | `orders` ligado a `contact_id` | id do evento do provedor | — | `orders.provider` |
| Carrinho/checkout Stripe no chat | `orders` (+ compra/matrícula se for produto/curso da loja) | sessão do Stripe | — | metadata da sessão |
| Agendamento (Google Agenda pela IA) | `appointments`; lead vira "cliente" | — | — | — |
| Painel | não há criação nem importação de leads; só exportação CSV | — | — | — |

## Problemas encontrados

### Bugs (corrigidos neste commit)

1. **Venda pelo Stripe no chat não virava "Cliente".** `refreshLeadFromOrders` só contava pedidos com
   `payment_connection_id` (Asaas/Mercado Pago), e o webhook do Stripe Connect nem o chamava. O lead ficava em
   "Interessado" com total pago zero depois de pagar. Agora o webhook atualiza o lead e grava `paid_at`.
2. **Cada mensagem recebida sobrescrevia o nome do contato** com o nome do perfil no canal (o upsert mandava
   `name` sempre). O nome que a IA cadastrou ("Maria Silva") voltava a ser "Mari 🌸" na mensagem seguinte. No
   Gmail, o e-mail também era regravado. Agora só `profile_name` acompanha o canal; nome e e-mail existentes ficam.
3. **Descadastro do e-mail não chegava aos Leads.** O link "não quero mais receber" grava em `email_unsubscribes`,
   mas a tela Leads lê `contacts.unsubscribed_at`, que nada preenchia: a pessoa seguia com "Aceita e-mails" e
   entrava na exportação filtrada por consentimento (risco de LGPD). Agora o descadastro também revoga o
   consentimento dos leads com aquele e-mail.
4. **Inbox e MCP sem o e-mail do contato.** A conversa lia `metadata.email`, que deixou de ser usado na migração
   00053; o e-mail fica em `contacts.email`. Corrigido (com o antigo como reserva).
5. **Carrinho vazio aparecia como compra** na ficha do lead (pedidos `draft` do Stripe). Agora fica de fora.

### Dados duplicados ou perdidos (propostos, não feitos)

6. **Mesma pessoa em vários leads.** Não há junção entre canais: WhatsApp, Instagram e e-mail da mesma pessoa
   são três leads, cada um com seu status. O telefone e o e-mail que a IA coleta não são usados para encontrar o
   contato existente.
7. **Lead do chat e cliente da loja não se ligam.** A compra pela loja não toca `contacts`; o lead que comprou
   pela página continua "Interessado" no funil.
8. **Formulário da página não gera lead.** Vai só para `store_subscribers` e aparece em Clientes como
   "Inscrito". É coerente com "lista de e-mails", mas o criador espera ver esse contato também no funil.
9. **Nenhuma atribuição de origem.** Nem o lead nem a compra guardam de onde a pessoa veio (canal de entrada,
   UTM, cupom, campanha). `signup_attribution` (00071) existe só para empresas.
10. **Pedido Stripe abandonado fica "checkout" para sempre** (não há tratamento de `checkout.session.expired`),
    então o lead pode ficar em "Aguardando pagamento" se depois receber outra cobrança.
11. **Cobranças Stripe do chat não aparecem no Inbox.** `listConversationOrders` filtra `provider` não nulo; a
    ficha do lead mostra, o Inbox não.
12. **Inscrito que se descadastrou e volta a se inscrever pelo formulário continua bloqueado.** Escolha segura
    (o formulário não confirma o e-mail), mas não há aviso ao criador.

### Conceitos confusos

13. **"Cliente" tem dois sentidos.** No funil, é quem pagou no chat **ou agendou** (agendamento gratuito
    também conta). Na tela Clientes, é quem comprou na loja. Um cliente do funil pode não estar em Clientes e
    vice-versa.
14. **Dois consentimentos.** `contacts.email_consent` (sim explícito no chat, LGPD) e a lista da tela Clientes
    (compradores e inscritos, menos `email_unsubscribes`). As campanhas usam só a segunda: o "Aceita e-mails" do
    lead não tem efeito em nenhum envio.
15. **Status, etapas, interesses e "Tipo".** O funil usa `lead_status` + `stage_id` (etapas próprias), as
    "etiquetas" são `interests` da IA, e Clientes usa "Cliente/Inscrito/Descadastrado". São três vocabulários
    para a mesma pessoa.

### Telas redundantes ou com navegação quebrada

16. Leads → conversa funciona (botão na ficha). Inbox → lead **não existe**: a conversa não mostra status,
    interesses nem compras, nem leva à ficha.
17. Clientes não leva à conversa nem ao lead; Leads não mostra compras da loja (só pedidos do chat).
18. Leads exige o recurso `leads`; Clientes exige papel admin e um dos recursos de loja. Um atendente vê o
    funil, mas não sabe se o lead já comprou na loja.

## Proposta de modelo

Uma pessoa por empresa, com vários identificadores; "lead" e "cliente" viram **estado**, não tabelas.

1. **`people`** (ou reaproveitar `contacts` como pessoa): `id, organization_id, name, email, phone, first_source,
   first_utm, created_at, lifecycle` (`lead` → `cliente`), `email_consent`, `unsubscribed_at`.
2. **`person_identities`**: `(person_id, kind, value)` único por empresa — `whatsapp:+55…`, `ig:…`, `tg:…`,
   `email:…`, `web:…`. Cada canal acha a pessoa pela identidade; e-mail e telefone confirmados (IA, checkout,
   formulário) juntam identidades na mesma pessoa. Fusão manual no painel para os casos ambíguos.
3. **Compras ligadas à pessoa**: `person_id` em `orders`, `digital_product_purchases`, `course_enrollments` e
   `store_subscribers`, preenchido pelo e-mail no webhook. "Cliente" = tem pagamento confirmado em qualquer
   canal; agendamento vira etapa própria ("Agendou"), não "Cliente".
4. **Um só consentimento**: `email_unsubscribes` vira a fonte da verdade do descadastro; o "sim" do chat e do
   formulário vira inscrição na lista da tela Clientes.
5. **Telas**: Leads = funil (quem ainda não comprou e todos os status); Clientes = quem comprou + campanhas;
   a **ficha da pessoa** é a mesma nas duas e no Inbox (painel lateral da conversa), com conversas de todos os
   canais, compras da loja e do chat, etapa, interesses e consentimento.

Ordem sugerida: (a) gravar origem/UTM no formulário e no checkout; (b) `person_id` nas compras com backfill por
e-mail e lead do formulário; (c) identidades e fusão; (d) ficha única no Inbox. A (b) e a (c) reescrevem dados e
ficam para a sua decisão.
