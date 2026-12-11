-- No more business/creator split: every company that already exists gets everything (top plan "business").
-- Companies without a Stripe subscription move to the plan itself. Paying companies keep their Stripe plan (the
-- subscription sync would put it back) and get every feature and the top plan's limits as per-company exceptions,
-- editable in /admin.

update public.organizations
set subscription_plan = 'business', updated_at = now()
where deleted_at is null
  and stripe_subscription_id is null
  and subscription_plan is distinct from 'business';

update public.organizations
set feature_overrides = jsonb_build_object(
      'features', '{"whatsapp": true, "instagram": true, "messenger": true, "email_channel": true, "telegram": true, "web_chat": true, "inbox": true, "handoff": true, "handoff_email": true, "calendar": true, "knowledge_base": true, "followup": true, "leads": true, "creator_store": true, "digital_products": true, "mentoring": true, "broadcasts": true, "courses": true, "live_lessons": true, "chat_payments": true, "store": true, "api_mcp": true, "priority_support": true, "assisted_onboarding": true}'::jsonb,
      'limits', jsonb_build_object('messageQuota', 5000, 'maxMembers', 15),
      'note', 'Acesso completo para quem já era cliente antes dos planos novos'
    ),
    updated_at = now()
where deleted_at is null
  and stripe_subscription_id is not null
  and subscription_plan is distinct from 'business'
  and (feature_overrides is null or feature_overrides = '{}'::jsonb or feature_overrides = 'null'::jsonb);
