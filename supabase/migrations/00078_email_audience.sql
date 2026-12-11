-- E-mail campaigns to the company's audience: who gets each one, when it goes out, an optional featured product or
-- course, and people who asked to stop receiving them.

alter table public.email_broadcasts
  add column if not exists audience text not null default 'all',
  add column if not exists audience_label text,
  add column if not exists failed_count integer not null default 0,
  add column if not exists scheduled_at timestamptz,
  add column if not exists featured_ref text;

alter table public.email_broadcasts drop constraint if exists email_broadcasts_status_check;
alter table public.email_broadcasts add constraint email_broadcasts_status_check
  check (status in ('draft', 'scheduled', 'sending', 'sent', 'failed', 'canceled'));

create index if not exists idx_broadcasts_scheduled on public.email_broadcasts (scheduled_at) where status = 'scheduled';

-- Unsubscribed from a company's e-mails (link in every e-mail). Never e-mailed again by that company.
create table if not exists public.email_unsubscribes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  email            text not null,
  created_at       timestamptz not null default now(),
  unique (organization_id, email)
);

alter table public.email_unsubscribes enable row level security;
create policy email_unsubscribes_admin_select on public.email_unsubscribes
  for select using (public.is_org_admin(organization_id));
