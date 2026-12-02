-- Leads: each contact becomes a lead with an e-mail, marketing consent (LGPD), a status,
-- interests and a one-line summary written by the AI, plus payment totals.
-- Additive only: new nullable columns, a trigger and a one-time backfill.

alter table public.contacts
  add column if not exists email text,
  add column if not exists email_consent boolean not null default false,
  add column if not exists email_consent_at timestamptz,
  add column if not exists unsubscribed_at timestamptz,
  add column if not exists lead_status text not null default 'novo',
  add column if not exists lead_summary text,
  add column if not exists interests text[] not null default '{}',
  add column if not exists lead_classified_at timestamptz,
  add column if not exists last_contact_at timestamptz,
  add column if not exists total_paid_cents integer not null default 0,
  add column if not exists paid_orders_count integer not null default 0;

alter table public.contacts drop constraint if exists contacts_lead_status_check;
alter table public.contacts add constraint contacts_lead_status_check
  check (lead_status in ('novo', 'interessado', 'aguardando_pagamento', 'cliente', 'perdido'));

create index if not exists contacts_org_lead_status_idx on public.contacts (organization_id, lead_status);
create index if not exists contacts_org_last_contact_idx on public.contacts (organization_id, last_contact_at desc nulls last);

-- Keep contacts.last_contact_at in step with the conversation's last message.
create or replace function public.touch_contact_last_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.last_message_at is not null
     and (old.last_message_at is null or new.last_message_at > old.last_message_at) then
    update public.contacts
       set last_contact_at = greatest(coalesce(last_contact_at, new.last_message_at), new.last_message_at)
     where id = new.contact_id;
  end if;
  return new;
end;
$$;

drop trigger if exists conversations_touch_contact on public.conversations;
create trigger conversations_touch_contact
  after insert or update of last_message_at on public.conversations
  for each row execute function public.touch_contact_last_contact();

-- One-time backfill for existing contacts.
update public.contacts c
   set last_contact_at = s.last_at
  from (
    select contact_id, max(coalesce(last_message_at, created_at)) as last_at
      from public.conversations
     where contact_id is not null
     group by contact_id
  ) s
 where s.contact_id = c.id
   and c.last_contact_at is null;

update public.contacts c
   set email = lower(c.metadata->>'email')
 where c.email is null
   and c.metadata ? 'email'
   and (c.metadata->>'email') ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$';

update public.contacts c
   set total_paid_cents = s.total,
       paid_orders_count = s.cnt,
       lead_status = 'cliente'
  from (
    select contact_id, sum(total_amount)::int as total, count(*)::int as cnt
      from public.orders
     where status = 'paid' and contact_id is not null
     group by contact_id
  ) s
 where s.contact_id = c.id;

update public.contacts c
   set lead_status = 'aguardando_pagamento'
 where c.lead_status = 'novo'
   and exists (select 1 from public.orders o where o.contact_id = c.id and o.status = 'checkout' and o.payment_connection_id is not null);
