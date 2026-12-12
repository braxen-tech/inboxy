-- Company roles (RBAC) aligned between the app and RLS. See docs/adr/011-rbac.md.
-- Additive and idempotent: safe to run more than once, on staging and production.
--
-- Model:
--   owner  = organizations.owner_user_id (not a stored role)
--   admin / agent / viewer = organization_members.role
--   customers (portal students and buyers) = public.users role 'end_user', never members
-- The app checks fine-grained permissions (src/lib/permissions.ts). The database mirrors two coarse levels:
--   private.is_org_member(org)  any role on the team of an active company
--   private.is_org_admin(org)   owner or admin of an active company
-- The helpers live in the `private` schema, which PostgREST does not expose, so they cannot be called as RPCs.

-- ------------------------------------------------------------
-- 1. Helpers in a schema the API does not expose
-- ------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Effective role of the signed-in user in an active (not removed, not suspended) company; null = not on the team.
CREATE OR REPLACE FUNCTION private.org_role(p_org_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN o.owner_user_id = auth.uid() THEN 'owner'
    ELSE (
      SELECT m.role FROM public.organization_members m
      WHERE m.organization_id = o.id AND m.user_id = auth.uid()
    )
  END
  FROM public.organizations o
  WHERE o.id = p_org_id AND o.deleted_at IS NULL AND o.suspended_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION private.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT private.org_role(p_org_id) IS NOT NULL; $$;

CREATE OR REPLACE FUNCTION private.is_org_admin(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT coalesce(private.org_role(p_org_id) IN ('owner', 'admin'), false); $$;

REVOKE EXECUTE ON FUNCTION private.org_role(uuid), private.is_org_member(uuid), private.is_org_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.org_role(uuid), private.is_org_member(uuid), private.is_org_admin(uuid) TO authenticated, service_role;

-- public.is_org_admin is kept only for policies created elsewhere (00083 notifications). It now follows the same
-- model (owner included, removed/suspended companies excluded) and is no longer SECURITY DEFINER. New policies use
-- private.is_org_admin; drop this one once nothing references it.
CREATE OR REPLACE FUNCTION public.is_org_admin(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$ SELECT private.is_org_admin(p_org_id); $$;
REVOKE EXECUTE ON FUNCTION public.is_org_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_admin(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 2. Roles: add the read-only "viewer"
-- ------------------------------------------------------------
ALTER TABLE public.organization_members DROP CONSTRAINT IF EXISTS organization_members_role_check;
ALTER TABLE public.organization_members ADD CONSTRAINT organization_members_role_check
  CHECK (role IN ('admin', 'agent', 'viewer'));

ALTER TABLE public.organization_invites DROP CONSTRAINT IF EXISTS organization_invites_role_check;
ALTER TABLE public.organization_invites ADD CONSTRAINT organization_invites_role_check
  CHECK (role IN ('admin', 'agent', 'viewer'));

-- Every owner is also listed as an admin member (companies created after 00048 had no row).
INSERT INTO public.organization_members (organization_id, user_id, role, display_name)
SELECT o.id, o.owner_user_id, 'admin', COALESCE(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))
FROM public.organizations o
JOIN auth.users u ON u.id = o.owner_user_id
WHERE o.owner_user_id IS NOT NULL
ON CONFLICT (organization_id, user_id) DO UPDATE SET role = 'admin';

-- ------------------------------------------------------------
-- 3. RLS: one model for every company table
-- ------------------------------------------------------------
-- Owner-only policies (owner_user_id = auth.uid()) ignored invited admins and applied to the `public` role.
-- They are replaced by admin policies on `authenticated`. The app itself reads and writes with the service role
-- after requireOrgPermission; these policies are defense in depth for the public API.
DO $$
DECLARE
  t text;
BEGIN
  -- Tables with organization_id: owner/admin manage everything.
  FOREACH t IN ARRAY ARRAY[
    'channel_configs', 'courses', 'digital_products', 'email_broadcasts', 'orders',
    'store_banners', 'store_blocks', 'store_discounts', 'store_social_links'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'org_owner_' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (private.is_org_admin(organization_id)) WITH CHECK (private.is_org_admin(organization_id))',
      t || '_admin_all', t);
  END LOOP;
END $$;

-- Old names that did not follow the org_owner_<table> pattern.
DROP POLICY IF EXISTS broadcasts_org_owner ON public.email_broadcasts;
DROP POLICY IF EXISTS org_members_orders ON public.orders;

DROP POLICY IF EXISTS org_members_order_items ON public.order_items;
DROP POLICY IF EXISTS order_items_admin_all ON public.order_items;
CREATE POLICY order_items_admin_all ON public.order_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND private.is_org_admin(o.organization_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND private.is_org_admin(o.organization_id)));

DROP POLICY IF EXISTS store_subscribers_owner_select ON public.store_subscribers;
DROP POLICY IF EXISTS store_subscribers_admin_select ON public.store_subscribers;
CREATE POLICY store_subscribers_admin_select ON public.store_subscribers FOR SELECT TO authenticated
  USING (private.is_org_admin(organization_id));

DROP POLICY IF EXISTS org_owner_course_modules ON public.course_modules;
DROP POLICY IF EXISTS course_modules_admin_all ON public.course_modules;
CREATE POLICY course_modules_admin_all ON public.course_modules FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND private.is_org_admin(c.organization_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND private.is_org_admin(c.organization_id)));

DROP POLICY IF EXISTS org_owner_course_lessons ON public.course_lessons;
DROP POLICY IF EXISTS course_lessons_admin_all ON public.course_lessons;
CREATE POLICY course_lessons_admin_all ON public.course_lessons FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.course_modules m JOIN public.courses c ON c.id = m.course_id
    WHERE m.id = module_id AND private.is_org_admin(c.organization_id)))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.course_modules m JOIN public.courses c ON c.id = m.course_id
    WHERE m.id = module_id AND private.is_org_admin(c.organization_id)));

DROP POLICY IF EXISTS org_owner_see_enrollments ON public.course_enrollments;
DROP POLICY IF EXISTS course_enrollments_admin_select ON public.course_enrollments;
CREATE POLICY course_enrollments_admin_select ON public.course_enrollments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND private.is_org_admin(c.organization_id)));

DROP POLICY IF EXISTS org_owner_see_purchases ON public.digital_product_purchases;
DROP POLICY IF EXISTS digital_product_purchases_admin_select ON public.digital_product_purchases;
CREATE POLICY digital_product_purchases_admin_select ON public.digital_product_purchases FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.digital_products p WHERE p.id = product_id AND private.is_org_admin(p.organization_id)));

DROP POLICY IF EXISTS org_owner_see_mentoring_bookings ON public.mentoring_bookings;
DROP POLICY IF EXISTS mentoring_bookings_admin_select ON public.mentoring_bookings;
CREATE POLICY mentoring_bookings_admin_select ON public.mentoring_bookings FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.course_lessons l
    JOIN public.course_modules m ON m.id = l.module_id
    JOIN public.courses c ON c.id = m.course_id
    WHERE l.id = lesson_id AND private.is_org_admin(c.organization_id)));

-- Knowledge base: the owner-only duplicates go; the admin policies (00048) stay.
DROP POLICY IF EXISTS kb_documents_owner_select ON public.kb_documents;
DROP POLICY IF EXISTS kb_documents_owner_insert ON public.kb_documents;
DROP POLICY IF EXISTS kb_documents_owner_delete ON public.kb_documents;
DROP POLICY IF EXISTS kb_chunks_owner_select ON public.kb_chunks;

-- Organizations: the team may read its company; nobody updates it through the API. Plan, overrides, suspension
-- and ownership were writable by any owner/admin with the public key (UPDATE policies with no column limits).
-- Every write goes through server actions with the service role.
DROP POLICY IF EXISTS organizations_owner_select ON public.organizations;
DROP POLICY IF EXISTS organizations_owner_update ON public.organizations;
DROP POLICY IF EXISTS organizations_admin_update ON public.organizations;
DROP POLICY IF EXISTS organizations_admin_select ON public.organizations;
DROP POLICY IF EXISTS organizations_team_select ON public.organizations;
CREATE POLICY organizations_team_select ON public.organizations FOR SELECT TO authenticated
  USING (private.is_org_member(id));

-- public.users: one row per person. `users_self` (FOR ALL) let anyone rewrite their own role and organization_id
-- (e.g. become 'org_owner' of another company for the sale e-mails). Now read-only for the person; the server
-- writes with the service role.
DROP POLICY IF EXISTS users_self ON public.users;
DROP POLICY IF EXISTS users_self_select ON public.users;
CREATE POLICY users_self_select ON public.users FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS org_owner_sees_end_users ON public.users;
DROP POLICY IF EXISTS users_admin_select_customers ON public.users;
CREATE POLICY users_admin_select_customers ON public.users FOR SELECT TO authenticated
  USING (role = 'end_user' AND private.is_org_admin(organization_id));

-- Remaining policies that call public.is_org_admin move to the private helper and to `authenticated`.
-- (notifications, from 00083, is left to its own migration.)
DO $$
DECLARE
  p record;
  new_qual text;
  new_check text;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check, roles
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename <> 'notifications'
      AND (qual ~ '(^|[^.])is_org_admin\(' OR with_check ~ '(^|[^.])is_org_admin\(')
  LOOP
    new_qual := regexp_replace(p.qual, '(^|[^.])is_org_admin\(', '\1private.is_org_admin(', 'g');
    new_check := regexp_replace(p.with_check, '(^|[^.])is_org_admin\(', '\1private.is_org_admin(', 'g');
    IF new_qual IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON public.%I USING (%s)', p.policyname, p.tablename, new_qual);
    END IF;
    IF new_check IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON public.%I WITH CHECK (%s)', p.policyname, p.tablename, new_check);
    END IF;
    IF p.roles = ARRAY['public']::name[] THEN
      EXECUTE format('ALTER POLICY %I ON public.%I TO authenticated', p.policyname, p.tablename);
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 4. Customers: purchases are linked only to confirmed e-mails
-- ------------------------------------------------------------
-- The signup trigger linked purchases and enrollments to any new account with the same e-mail, before the e-mail
-- was confirmed: signing up with someone else's address claimed their courses. Linking now happens only in the app
-- (linkUnclaimedPurchases, confirmed e-mails), which the portal library runs on every visit.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role     text;
  v_org_id   uuid;
  v_org_slug text;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'org_owner');

  IF v_role = 'end_user' THEN
    v_org_slug := NEW.raw_user_meta_data->>'org_slug';
    SELECT id INTO v_org_id FROM public.organizations WHERE slug = v_org_slug LIMIT 1;

    INSERT INTO public.users (id, role, organization_id, email, name)
    VALUES (
      NEW.id,
      'end_user',
      v_org_id,
      NEW.email,
      COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1))
    )
    ON CONFLICT (id) DO NOTHING;
  ELSE
    INSERT INTO public.users (id, role, organization_id, email, name)
    VALUES (
      NEW.id,
      'org_owner',
      NULL,
      NEW.email,
      COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1))
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 5. Audit trail: append-only, searchable by person
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON public.audit_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_target ON public.audit_log ((details ->> 'target_user_id'), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON public.audit_log (action, created_at DESC);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_log FROM anon, authenticated;

-- Even the service role cannot rewrite history. The only update allowed is the FK's ON DELETE SET NULL when a
-- company is hard-deleted. Retention purges must disable the trigger explicitly (docs/runbook.md).
CREATE OR REPLACE FUNCTION private.audit_log_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.id = OLD.id AND NEW.action = OLD.action AND NEW.created_at = OLD.created_at
     AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id AND NEW.details IS NOT DISTINCT FROM OLD.details
     AND NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$;
REVOKE EXECUTE ON FUNCTION private.audit_log_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_log_append_only ON public.audit_log;
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION private.audit_log_append_only();
