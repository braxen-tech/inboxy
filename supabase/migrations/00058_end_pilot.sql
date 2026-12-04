-- End of the free pilot: companies on the pilot grant, or "trialing" without any Stripe subscription,
-- must choose a plan (14-day trial with card) at their next login. Data only; channels, conversations,
-- instructions and the knowledge base are untouched.
-- Apply only after the new plans are live in Stripe and INBOXY_PILOT_MODE is off.

update public.organizations
set subscription_status = 'incomplete',
    stripe_subscription_id = null
where stripe_subscription_id = 'pilot'
   or (subscription_status = 'trialing' and stripe_subscription_id is null);
