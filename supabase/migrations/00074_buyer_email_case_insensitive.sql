-- Buyer e-mails come from Stripe exactly as typed ("Joao@Gmail.com"), while Supabase Auth stores them lowercased.
-- Store them lowercased and compare case-insensitively so purchases always reach the buyer's account.

UPDATE public.digital_product_purchases SET buyer_email = lower(trim(buyer_email))
WHERE buyer_email IS NOT NULL AND buyer_email <> lower(trim(buyer_email));
UPDATE public.course_enrollments SET buyer_email = lower(trim(buyer_email))
WHERE buyer_email IS NOT NULL AND buyer_email <> lower(trim(buyer_email));

CREATE INDEX IF NOT EXISTS digital_product_purchases_unlinked_email_idx
  ON public.digital_product_purchases (buyer_email) WHERE end_user_id IS NULL;
CREATE INDEX IF NOT EXISTS course_enrollments_unlinked_email_idx
  ON public.course_enrollments (buyer_email) WHERE end_user_id IS NULL;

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
    WHERE buyer_email = lower(trim(NEW.email)) AND end_user_id IS NULL;

    UPDATE public.course_enrollments
    SET end_user_id = NEW.id
    WHERE buyer_email = lower(trim(NEW.email)) AND end_user_id IS NULL;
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
