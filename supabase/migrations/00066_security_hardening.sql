-- Security hardening (Supabase advisors) + storage buckets missing in production.
-- Idempotent: safe to run more than once.

-- 1. SECURITY DEFINER functions must not be callable through the public API.
--    The app calls RPCs with the service role only; triggers run regardless of EXECUTE grants.
--    is_org_admin stays executable: RLS policies call it as the signed-in user.
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_discount_uses(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_contact_last_contact() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_discount_uses(text) TO service_role;

-- Usage counters and KB search are server-only too.
REVOKE EXECUTE ON FUNCTION public.increment_usage_counters(uuid, date, integer, integer, bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_usage_counters(uuid, date, integer, integer, bigint, bigint) TO service_role;
REVOKE EXECUTE ON FUNCTION public.match_kb_chunks(uuid, vector, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_kb_chunks(uuid, vector, integer) TO service_role;

-- 2. Fixed search_path (prevents hijacking through objects created in another schema).
ALTER FUNCTION public.increment_discount_uses(text) SET search_path = public;
ALTER FUNCTION public.current_organization_id() SET search_path = public;
ALTER FUNCTION public.update_updated_at() SET search_path = public;
ALTER FUNCTION public.increment_usage_counters(uuid, date, integer, integer, bigint, bigint) SET search_path = public;
ALTER FUNCTION public.match_kb_chunks(uuid, vector, integer) SET search_path = public, extensions;

-- 3. Storage buckets used by the app (production had none, so uploads failed).
--    Writes go through the server (service role); only the public buckets are readable by URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('kb-documents', 'kb-documents', false, 10485760, ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown', 'text/csv', 'application/csv'
  ]),
  ('course-thumbnails', 'course-thumbnails', true, 5242880, ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif'
  ]),
  ('digital-products', 'digital-products', false, 104857600, NULL),
  ('store-images', 'store-images', true, 5242880, ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif'
  ])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
