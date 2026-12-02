-- Bring your own AI: a company can plug its own OpenAI or Anthropic API key, and the agent
-- runs on that key (tokens are billed to the company). Without a key, nothing changes:
-- the platform's Anthropic key and organizations.model keep being used.
-- Additive only.

alter table public.organizations
  add column if not exists ai_provider text,
  add column if not exists ai_api_key_enc text,
  add column if not exists ai_key_hint text,
  add column if not exists ai_key_status text,
  add column if not exists ai_key_error text,
  add column if not exists ai_models jsonb,
  add column if not exists ai_models_fetched_at timestamptz;

alter table public.organizations drop constraint if exists organizations_ai_provider_check;
alter table public.organizations add constraint organizations_ai_provider_check
  check (ai_provider is null or ai_provider in ('anthropic', 'openai'));

alter table public.organizations drop constraint if exists organizations_ai_key_status_check;
alter table public.organizations add constraint organizations_ai_key_status_check
  check (ai_key_status is null or ai_key_status in ('active', 'invalid'));

-- A provider is only set together with its key.
alter table public.organizations drop constraint if exists organizations_ai_key_pair_check;
alter table public.organizations add constraint organizations_ai_key_pair_check
  check ((ai_provider is null) = (ai_api_key_enc is null));
