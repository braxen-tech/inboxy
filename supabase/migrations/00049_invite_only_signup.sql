-- Invite-only: a new auth user no longer gets an organization created automatically.
-- Organizations are created by the platform admin (inviteCompany) or, when public signup is
-- re-enabled, by ensureUserOrganization in the app. The trigger only records the profile row.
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
    );

    UPDATE public.digital_product_purchases
    SET end_user_id = NEW.id
    WHERE buyer_email = NEW.email AND end_user_id IS NULL;

    UPDATE public.course_enrollments
    SET end_user_id = NEW.id
    WHERE buyer_email = NEW.email AND end_user_id IS NULL;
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
