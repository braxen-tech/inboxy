-- Chat payments: pluggable payment providers (Asaas first), billable services and chat charges.

CREATE TABLE IF NOT EXISTS public.payment_connections (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider            text NOT NULL CHECK (provider IN ('asaas')),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'error', 'disabled')),
  credentials_enc     text,
  webhook_secret_enc  text,
  external_account_id text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default          boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, provider)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_connections_default
  ON public.payment_connections (organization_id) WHERE is_default AND status <> 'disabled';
DROP TRIGGER IF EXISTS set_updated_at_payment_connections ON public.payment_connections;
CREATE TRIGGER set_updated_at_payment_connections
  BEFORE UPDATE ON public.payment_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
ALTER TABLE public.payment_connections ENABLE ROW LEVEL SECURITY;
-- Credentials never go to the browser: no client policies; the app reads it with the service role.

CREATE TABLE IF NOT EXISTS public.services (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(trim(name)) > 0),
  description      text,
  price_cents      integer NOT NULL CHECK (price_cents > 0),
  active           boolean NOT NULL DEFAULT true,
  sort             integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_services_org ON public.services (organization_id, active, sort);
DROP TRIGGER IF EXISTS set_updated_at_services ON public.services;
CREATE TRIGGER set_updated_at_services
  BEFORE UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS services_admin_all ON public.services;
CREATE POLICY services_admin_all ON public.services
  FOR ALL TO authenticated
  USING (public.is_org_admin(organization_id))
  WITH CHECK (public.is_org_admin(organization_id));

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS platform_fee_percent numeric(5,2)
    CHECK (platform_fee_percent IS NULL OR (platform_fee_percent >= 0 AND platform_fee_percent <= 50)),
  ADD COLUMN IF NOT EXISTS payment_rules text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_connection_id uuid REFERENCES public.payment_connections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS external_charge_id text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS items jsonb,
  ADD COLUMN IF NOT EXISTS created_by text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS platform_fee_cents integer;
CREATE INDEX IF NOT EXISTS idx_orders_conversation ON public.orders (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_org_created ON public.orders (organization_id, created_at DESC);
