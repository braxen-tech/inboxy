-- When a scheduled Stripe cancellation takes effect (null = renews). Shown on the billing page.
alter table public.organizations add column if not exists subscription_cancel_at timestamptz;
