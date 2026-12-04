-- Chat payments: the business connects its own account (API key) on Asaas, Mercado Pago or Stripe.
-- No more Asaas subaccounts under the platform. Additive: only widens the allowed providers.
-- payment_connections.metadata keeps { mode: 'test'|'live', accountName, externalWebhookId }.
alter table public.payment_connections drop constraint if exists payment_connections_provider_check;
alter table public.payment_connections
  add constraint payment_connections_provider_check check (provider in ('asaas', 'mercadopago', 'stripe'));
