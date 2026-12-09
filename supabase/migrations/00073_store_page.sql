-- Creator page editor: the page as one document (theme, profile, ordered sections).
-- store_page_draft is what the editor autosaves; store_page is what the public site shows after "Publicar".
-- Both stay null until the creator uses the editor; until then the site is read from the older columns.
-- Covered by the existing RLS policies of organizations (writes go through server actions with the admin client).
alter table public.organizations
  add column if not exists store_page jsonb,
  add column if not exists store_page_draft jsonb,
  add column if not exists store_page_published_at timestamptz,
  add column if not exists store_page_draft_updated_at timestamptz;

comment on column public.organizations.store_page is 'Published creator page (src/lib/store-page.ts). Null = legacy columns.';
comment on column public.organizations.store_page_draft is 'Unpublished editor draft of the creator page.';

-- "Captura de e-mail" section: visitors who left their e-mail on the creator's page.
create table if not exists public.store_subscribers (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  email            text not null,
  name             text,
  created_at       timestamptz not null default now(),
  unique (organization_id, email)
);
create index if not exists idx_store_subscribers_org on public.store_subscribers (organization_id, created_at desc);

alter table public.store_subscribers enable row level security;
-- Owners read their list in the dashboard; inserts come from the public server action (admin client).
create policy store_subscribers_owner_select on public.store_subscribers
  for select using (organization_id in (select id from public.organizations where owner_user_id = auth.uid()));
