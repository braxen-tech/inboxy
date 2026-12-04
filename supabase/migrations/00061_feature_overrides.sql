-- Per-company exceptions to the plan, set by the platform admin (src/lib/plan-features.ts, FeatureOverrides):
-- {"features": {"chat_payments": true}, "limits": {"maxMembers": 10}, "note": "Piloto parceiro X"}
-- Additive: existing companies get {} and keep following their plan. RLS on organizations is unchanged
-- (members can read their company row; writes go through the platform admin action with the service role).
alter table public.organizations
  add column if not exists feature_overrides jsonb not null default '{}'::jsonb;

alter table public.organizations
  drop constraint if exists organizations_feature_overrides_is_object;
alter table public.organizations
  add constraint organizations_feature_overrides_is_object check (jsonb_typeof(feature_overrides) = 'object');
