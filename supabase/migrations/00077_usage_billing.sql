-- Usage billing: video (Mux storage and views, live classes) and AI replies above the plan, shown to the
-- company with our margin and added to its next Stripe invoice (src/lib/usage-billing.ts).

-- One row per measured quantity. source_ref makes every measurement idempotent (daily cron reruns, webhook retries).
create table if not exists public.video_usage_records (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  course_id        uuid references public.courses(id) on delete set null,
  day              date not null,
  -- stored: minutes of video kept that day (snapshot); delivered: minutes watched; live: minutes broadcast live
  metric           text not null check (metric in ('stored', 'delivered', 'live')),
  minutes          numeric(14, 2) not null check (minutes >= 0),
  source_ref       text not null unique,
  created_at       timestamptz not null default now()
);
create index if not exists idx_video_usage_org_day on public.video_usage_records (organization_id, day);

alter table public.video_usage_records enable row level security;
create policy video_usage_records_admin_select on public.video_usage_records
  for select using (public.is_org_admin(organization_id));

-- What was added to the company's invoice for a past month (one row per company and month).
create table if not exists public.usage_charges (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id) on delete cascade,
  period_month             date not null,
  video_brl                numeric(12, 2) not null default 0,
  ai_brl                   numeric(12, 2) not null default 0,
  total_brl                numeric(12, 2) not null default 0,
  ai_extra_replies         integer not null default 0,
  stripe_invoice_item_id   text,
  status                   text not null default 'pending' check (status in ('pending', 'invoiced', 'skipped', 'failed')),
  created_at               timestamptz not null default now(),
  unique (organization_id, period_month)
);

alter table public.usage_charges enable row level security;
create policy usage_charges_admin_select on public.usage_charges
  for select using (public.is_org_admin(organization_id));

-- AI past the plan's replies: off = the AI hands over to the team (as before); on = it keeps answering and each
-- extra reply is billed. Optional monthly ceiling for the extra AI spend.
alter table public.organizations
  add column if not exists ai_overage_enabled boolean not null default false,
  add column if not exists ai_overage_cap_brl numeric(10, 2) check (ai_overage_cap_brl is null or ai_overage_cap_brl > 0);
