-- Team + own Inbox (replaces Chatwoot as the human-agent workspace).
-- Additive and idempotent: safe to run on the live DB. Nothing is dropped
-- (chatwoot_* columns stay until a later cleanup migration).
--
-- Access model: these tables are read/written server-side with the service
-- role after app-level checks (src/lib/authz-server.ts), same as the rest of
-- the dashboard. RLS is enabled with no public policies, so the anon/auth
-- roles cannot reach them through the REST API.

-- ------------------------------------------------------------
-- 1. Organization members (owner + invited admins/agents)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_members (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role             text NOT NULL DEFAULT 'agent' CHECK (role IN ('admin', 'agent')),
  display_name     text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members (user_id);

DROP TRIGGER IF EXISTS set_updated_at_organization_members ON public.organization_members;
CREATE TRIGGER set_updated_at_organization_members
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

-- Every existing owner becomes an admin member.
INSERT INTO public.organization_members (organization_id, user_id, role, display_name)
SELECT o.id, o.owner_user_id, 'admin', COALESCE(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))
FROM public.organizations o
JOIN auth.users u ON u.id = o.owner_user_id
WHERE o.owner_user_id IS NOT NULL
ON CONFLICT (organization_id, user_id) DO NOTHING;

-- ------------------------------------------------------------
-- 2. Invites (company admin invites agents; platform admin invites company admins)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_invites (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email            text NOT NULL,
  role             text NOT NULL DEFAULT 'agent' CHECK (role IN ('admin', 'agent')),
  display_name     text,
  token_hash       text NOT NULL UNIQUE,          -- sha256 of the token sent by e-mail
  invited_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at       timestamptz NOT NULL,
  accepted_at      timestamptz,
  accepted_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- One pending invite per e-mail per organization.
CREATE UNIQUE INDEX IF NOT EXISTS uq_org_invites_pending
  ON public.organization_invites (organization_id, lower(email))
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.organization_invites ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 3. Conversation assignment (human queue)
-- ------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_inbox
  ON public.conversations (organization_id, status, assigned_to, last_message_at DESC);

-- ------------------------------------------------------------
-- 4. Internal notes in the Inbox (never sent to the customer, never shown to the AI)
-- ------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS is_internal_note boolean NOT NULL DEFAULT false;

-- ------------------------------------------------------------
-- 5. Platform admin controls
-- ------------------------------------------------------------
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Product modules per company (chosen by the platform admin):
--   atendimento: Inbox, AI agent, knowledge base, WhatsApp/Telegram, Cal.com, team
--   criador:     store, digital products, courses, mentoring, customers, e-mails, finances
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS modules text[] NOT NULL DEFAULT ARRAY['atendimento']::text[];

ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_modules_check;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_modules_check
  CHECK (cardinality(modules) > 0 AND modules <@ ARRAY['atendimento', 'criador']::text[]);

-- Existing companies keep what they use today: creator data => creator module too.
UPDATE public.organizations o
SET modules = ARRAY['atendimento', 'criador']::text[]
WHERE NOT ('criador' = ANY (o.modules))
  AND (
    o.store_enabled IS TRUE
    OR EXISTS (SELECT 1 FROM public.digital_products d WHERE d.organization_id = o.id)
    OR EXISTS (SELECT 1 FROM public.courses c WHERE c.organization_id = o.id)
    OR EXISTS (SELECT 1 FROM public.store_blocks b WHERE b.organization_id = o.id)
  );

-- ------------------------------------------------------------
-- 6. RLS: invited admins get the same access the owner has today
-- ------------------------------------------------------------
-- SECURITY DEFINER so policies can read organization_members (which has no
-- public policies) without recursion; fixed search_path per Supabase lint 0011.
CREATE OR REPLACE FUNCTION public.is_org_admin(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_org_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_admin(uuid) TO authenticated;

DROP POLICY IF EXISTS organizations_admin_select ON public.organizations;
CREATE POLICY organizations_admin_select ON public.organizations
  FOR SELECT TO authenticated USING (public.is_org_admin(id));

DROP POLICY IF EXISTS organizations_admin_update ON public.organizations;
CREATE POLICY organizations_admin_update ON public.organizations
  FOR UPDATE TO authenticated USING (public.is_org_admin(id)) WITH CHECK (public.is_org_admin(id));

DROP POLICY IF EXISTS kb_documents_admin_select ON public.kb_documents;
CREATE POLICY kb_documents_admin_select ON public.kb_documents
  FOR SELECT TO authenticated USING (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS kb_documents_admin_insert ON public.kb_documents;
CREATE POLICY kb_documents_admin_insert ON public.kb_documents
  FOR INSERT TO authenticated WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS kb_documents_admin_delete ON public.kb_documents;
CREATE POLICY kb_documents_admin_delete ON public.kb_documents
  FOR DELETE TO authenticated USING (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS kb_chunks_admin_select ON public.kb_chunks;
CREATE POLICY kb_chunks_admin_select ON public.kb_chunks
  FOR SELECT TO authenticated USING (public.is_org_admin(organization_id));
