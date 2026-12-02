-- Guided business-information fields (Agente de IA → Conhecimento). The app compiles them into
-- organizations.knowledge_base, which the agent keeps reading as before.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS knowledge_profile jsonb;
