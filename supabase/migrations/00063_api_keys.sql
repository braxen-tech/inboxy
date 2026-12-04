-- API keys a company creates to connect Claude, ChatGPT or its own systems to the Inboxy (MCP at /api/mcp).
-- Only the SHA-256 of the key is stored; the key itself is shown once. Additive.
CREATE TABLE IF NOT EXISTS public.api_keys (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  key_prefix       text NOT NULL,
  key_hash         text NOT NULL UNIQUE,
  scopes           text[] NOT NULL DEFAULT '{read}' CHECK (scopes <@ ARRAY['read','write']::text[]),
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_used_at     timestamptz,
  revoked_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_keys_org_idx ON public.api_keys (organization_id);

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS api_keys_admin_read ON public.api_keys;
CREATE POLICY api_keys_admin_read ON public.api_keys
  FOR SELECT TO authenticated
  USING (public.is_org_admin(organization_id));
