-- Coupons can be limited to one product or course ("Vale para"). Store prices are created per checkout
-- (no fixed Stripe product), so the limit is enforced by the app: a limited coupon has a Stripe coupon but
-- no typeable promotion code, and checkout applies it only to its item (link with ?cupom=CODE, or the AI).
ALTER TABLE public.store_discounts
  ADD COLUMN IF NOT EXISTS applies_to_kind text CHECK (applies_to_kind IN ('product', 'course')),
  ADD COLUMN IF NOT EXISTS applies_to_id uuid;

ALTER TABLE public.store_discounts DROP CONSTRAINT IF EXISTS store_discounts_applies_to_pair;
ALTER TABLE public.store_discounts
  ADD CONSTRAINT store_discounts_applies_to_pair
  CHECK ((applies_to_kind IS NULL) = (applies_to_id IS NULL));

-- Uses of coupons applied directly (no promotion code) are counted by coupon id.
CREATE OR REPLACE FUNCTION public.increment_discount_uses_by_coupon(coupon_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE store_discounts
  SET uses_count = uses_count + 1
  WHERE stripe_coupon_id = coupon_id AND stripe_promo_code_id IS NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_discount_uses_by_coupon(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_discount_uses_by_coupon(text) TO service_role;
