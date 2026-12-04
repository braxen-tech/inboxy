-- Platform AI moves to Claude Sonnet 5.5 (cheaper per token than Sonnet 4.6 and newer).
-- Only companies on the platform's AI (no own key): a company on its own key keeps the model it picked.
-- Data only. The code already maps the old ids at runtime (resolveAgentModel), so this just tidies the column.

update public.organizations
set model = 'claude-sonnet-5-5'
where ai_api_key_enc is null
  and (model is null or model in (
    'claude-sonnet-4-6', 'claude-sonnet-4-5', 'claude-sonnet-4-5-20250929',
    'claude-sonnet-4-20250514', 'claude-sonnet-4-0',
    'claude-haiku-4-5', 'claude-haiku-4-5-20251001'
  ));

alter table public.organizations alter column model set default 'claude-sonnet-5-5';
