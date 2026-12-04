-- 1) "Agenda" plan (scheduling only).
alter table public.organizations drop constraint if exists organizations_subscription_plan_check;
alter table public.organizations add constraint organizations_subscription_plan_check
  check (subscription_plan in ('agenda', 'starter', 'professional', 'business', 'byok'));

-- 2) Sales funnel columns named and ordered by each company.
-- Stages with system_status follow contacts.lead_status (the AI and payments move leads between them).
-- Stages without it are the company's own; a lead sits there while contacts.stage_id points to it.
create table if not exists public.lead_stages (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 40),
  position         integer not null default 0,
  system_status    text check (system_status in ('novo', 'interessado', 'aguardando_pagamento', 'cliente', 'perdido')),
  created_at       timestamptz not null default now(),
  unique (organization_id, system_status)
);
create index if not exists lead_stages_org_idx on public.lead_stages (organization_id, position);

alter table public.lead_stages enable row level security;
drop policy if exists lead_stages_admin_read on public.lead_stages;
create policy lead_stages_admin_read on public.lead_stages
  for select to authenticated
  using (public.is_org_admin(organization_id));

alter table public.contacts
  add column if not exists stage_id uuid references public.lead_stages(id) on delete set null;

-- 3) Optional: the AI registers the lead (name, e-mail, phone) at the start of the conversation.
alter table public.organizations
  add column if not exists lead_capture jsonb not null default '{}'::jsonb;
