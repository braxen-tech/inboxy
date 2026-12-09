-- The creator plans (Loja, Loja + Cursos) were missing from the plan check, so saving a creator subscription
-- failed and the company stayed without a plan.
alter table public.organizations drop constraint if exists organizations_subscription_plan_check;
alter table public.organizations add constraint organizations_subscription_plan_check
  check (subscription_plan in ('agenda', 'starter', 'professional', 'business', 'byok', 'creator_store', 'creator_courses'));
