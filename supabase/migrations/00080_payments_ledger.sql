-- One ledger of money received, whatever the gateway. The gateway is the source of truth: webhooks and a daily
-- reconciliation mirror its charges here, and the dashboard reads only this table.
create table if not exists public.payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  provider         text not null check (provider in ('stripe', 'asaas', 'mercado_pago')),
  external_id      text not null,
  source           text not null default 'other' check (source in ('store', 'course', 'chat', 'other')),
  status           text not null check (status in ('paid', 'partially_refunded', 'refunded', 'disputed', 'failed')),
  gross_cents      integer not null check (gross_cents >= 0),
  refunded_cents   integer not null default 0 check (refunded_cents >= 0),
  fee_cents        integer,
  currency         text not null default 'brl',
  description      text,
  customer_email   text,
  order_id         uuid references public.orders(id) on delete set null,
  paid_at          timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (provider, external_id)
);

create index if not exists payments_org_paid_at_idx on public.payments (organization_id, paid_at desc);

alter table public.payments enable row level security;
create policy payments_admin_select on public.payments
  for select using (public.is_org_admin(organization_id));
