# ADR-005: Meta Developer App Setup (One-Time)

## Status
Accepted (atualizado em dez/2026)

## Context
Cada empresa conecta o próprio WhatsApp em **Integrações → card WhatsApp**: `phone_number_id`, access token (permanente, de usuário de sistema) e **app secret** do app da Meta. Essas credenciais ficam criptografadas em `channel_connections`. Cada conexão tem webhook próprio, `POST /api/webhooks/channel/<connectionId>`, e um **verify token** próprio, ambos mostrados no card. **Embedded Signup** (BSP/TP) não está implementado e pode vir depois.

## Setup Instructions

### 1. Create Meta App
1. Go to https://developers.facebook.com/apps
2. Click "Create App" → Select "Business" type
3. App name: your SaaS name (e.g. "WhatsApp Agent")
4. Link to your Meta Business Suite account

### 2. Add Products
Add the following products to the app:
- **WhatsApp** — for messaging API
- **Facebook Login for Business** — só se usar Embedded Signup (opcional vs. MVP manual)

### 3. Facebook Login for Business
Só é necessário se o Embedded Signup for implementado. Hoje não há rotas de OAuth da Meta no app.

### 4. Configure WhatsApp
1. Getting Started → note the Phone Number ID and Token (for dev testing)
2. Configuration → Webhook URL: a URL mostrada no card do WhatsApp em Integrações (`https://inboxy.braxentech.com/api/webhooks/channel/<connectionId>`)
3. Configuration → Verify Token: o verify token mostrado no mesmo card
4. Configuration → Webhook fields: subscribe to `messages`

### 5. App Settings
1. Settings → Basic: note o App Secret e cole no card do WhatsApp (ele valida a assinatura dos webhooks)
2. Settings → Advanced → Security: Enable "Require App Secret" for API calls

### 6. Embedded Signup (opcional, além do MVP manual)
1. WhatsApp → Embedded Signup → Enable (se disponível para o app / parceiros)
2. Login Configuration com `whatsapp_business_management` e `whatsapp_business_messaging`

### 7. App Review
For production use beyond test users:
- Request `whatsapp_business_management` permission
- Request `whatsapp_business_messaging` permission
- Submit for App Review with use case description

## Environment Variables
Nenhuma obrigatória: token, app secret e verify token são por conexão. Opcional: `META_GRAPH_API_VERSION` (versão da Graph API).

## Consequences
- All tenants usam este Meta App para Cloud API; onboarding manual no dashboard até haver BSP/Embedded Signup
- Rotacão de tokens é responsabilidade do cliente quando não usam token de sistema sem expiração
- App Review is required for production launch (can take 2-5 business days)
- Development and testing can be done with test phone numbers without App Review
