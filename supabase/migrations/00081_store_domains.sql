-- A company's own domain for its store (loja.suamarca.com.br). One per company. The domain is attached to the
-- Vercel project through its API; the app serves the store from it once Vercel reports it verified and the DNS
-- points here (status 'active').
create table if not exists public.store_domains (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null unique references public.organizations(id) on delete cascade,
  domain           text not null unique check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+$'),
  apex_name        text,
  status           text not null default 'pending' check (status in ('pending', 'active', 'error')),
  dns_records      jsonb not null default '[]'::jsonb,
  last_error       text,
  last_checked_at  timestamptz,
  verified_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists store_domains_status_idx on public.store_domains (status);

alter table public.store_domains enable row level security;
create policy store_domains_admin_select on public.store_domains
  for select using (public.is_org_admin(organization_id));
