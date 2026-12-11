-- Checkout extras ("order bump"): other one-time products or courses a creator offers next to the buy button of a
-- product or course sales page. The buyer ticks them before Stripe Checkout opens, so everything is paid in one
-- session and the platform fee covers the extras too. Additive.
CREATE TABLE IF NOT EXISTS public.checkout_extras (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_kind      text NOT NULL CHECK (source_kind IN ('product', 'course')),
  source_id        uuid NOT NULL,
  extra_kind       text NOT NULL CHECK (extra_kind IN ('product', 'course')),
  extra_id         uuid NOT NULL,
  -- Special price for buyers who add it at checkout; NULL keeps the item's own price.
  price_brl        numeric(10,2) CHECK (price_brl IS NULL OR price_brl > 0),
  position         smallint NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_kind, source_id, extra_kind, extra_id),
  CHECK (NOT (source_kind = extra_kind AND source_id = extra_id))
);
CREATE INDEX IF NOT EXISTS checkout_extras_source_idx ON public.checkout_extras (source_kind, source_id);
CREATE INDEX IF NOT EXISTS checkout_extras_org_idx ON public.checkout_extras (organization_id);

ALTER TABLE public.checkout_extras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS checkout_extras_admin_read ON public.checkout_extras;
CREATE POLICY checkout_extras_admin_read ON public.checkout_extras
  FOR SELECT TO authenticated
  USING (public.is_org_admin(organization_id));
