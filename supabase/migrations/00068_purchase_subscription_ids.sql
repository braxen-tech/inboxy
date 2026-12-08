-- Recurring digital products and courses store the Stripe subscription on the purchase. The columns were
-- created by hand in existing databases; this makes a fresh database match. Safe to run again.
ALTER TABLE public.digital_product_purchases ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
ALTER TABLE public.course_enrollments ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;

CREATE INDEX IF NOT EXISTS idx_digital_purchases_stripe_subscription
  ON public.digital_product_purchases(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_course_enrollments_stripe_subscription
  ON public.course_enrollments(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;
