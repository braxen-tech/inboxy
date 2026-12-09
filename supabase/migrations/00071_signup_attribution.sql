-- First-touch marketing attribution (UTM tags, fbclid, gclid, landing page) saved when a company signs up.
-- Lets paid-traffic campaigns be measured per signup. Read only by platform admins (service role); the
-- organizations RLS policies already cover the table.
alter table public.organizations
  add column if not exists signup_attribution jsonb;

comment on column public.organizations.signup_attribution is
  'First-touch campaign data at signup: utm_*, fbclid, gclid, landing path, date.';
