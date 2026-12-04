-- New plans: "byok" (Conecte sua IA), a 14-day trial once per company, the billing interval and the
-- company's segment (asked in the signup flow, used to pre-fill the AI instructions).
-- Additive only: existing starter/professional/business rows keep working.

alter table public.organizations drop constraint if exists organizations_subscription_plan_check;
alter table public.organizations add constraint organizations_subscription_plan_check
  check (subscription_plan in ('starter', 'professional', 'business', 'byok'));

alter table public.organizations
  -- Set when the first trial starts; a company never gets a second trial.
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists billing_interval text,
  add column if not exists business_segment text,
  -- The company's own WhatsApp for us to reach them (not a channel the AI uses).
  add column if not exists contact_whatsapp text;

alter table public.organizations drop constraint if exists organizations_billing_interval_check;
alter table public.organizations add constraint organizations_billing_interval_check
  check (billing_interval is null or billing_interval in ('monthly', 'annual'));

-- A company without a Stripe subscription has no plan yet: "incomplete" (it used to default to "trialing",
-- which let a new company use everything without ever choosing a plan). Also accept every status Stripe sends.
alter table public.organizations drop constraint if exists organizations_subscription_status_check;
alter table public.organizations add constraint organizations_subscription_status_check
  check (subscription_status in (
    'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused'
  ));
alter table public.organizations alter column subscription_status set default 'incomplete';
