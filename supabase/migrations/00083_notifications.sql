-- Notifications: every notice the Inboxy sends (e-mail or the panel's bell), one row per recipient and channel.
-- It is the bell's inbox (in_app rows, read_at) and the audit trail of what was sent, failed or skipped.
-- Additive.

CREATE TABLE IF NOT EXISTS public.notifications (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_type        text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 60),
  -- Same event (Stripe retry, daily check) → same key: one notice per recipient and channel.
  dedupe_key        text NOT NULL CHECK (char_length(dedupe_key) BETWEEN 1 AND 300),
  channel           text NOT NULL CHECK (channel IN ('email', 'in_app')),
  recipient_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email   text,
  -- Braxen staff (PLATFORM_ADMIN_EMAILS): never shown to the company.
  platform          boolean NOT NULL DEFAULT false,
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  error             text,
  title             text NOT NULL,
  body              text,
  link              text,
  -- Summary for diagnosis only: ids, amounts, names of products. No e-mails, phones or documents.
  payload           jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  sent_at           timestamptz,
  read_at           timestamptz,
  CHECK (recipient_user_id IS NOT NULL OR recipient_email IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_idx
  ON public.notifications (dedupe_key, channel, (COALESCE(recipient_user_id::text, lower(recipient_email))));
CREATE INDEX IF NOT EXISTS notifications_org_created_idx
  ON public.notifications (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx
  ON public.notifications (recipient_user_id, created_at DESC)
  WHERE channel = 'in_app' AND read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Reads: company admins see the company's audit trail; anyone sees their own bell. Writes go through the
-- service role (server actions after the authorization check).
DROP POLICY IF EXISTS notifications_admin_read ON public.notifications;
CREATE POLICY notifications_admin_read ON public.notifications
  FOR SELECT TO authenticated
  USING (
    NOT platform AND organization_id IS NOT NULL AND (
      public.is_org_admin(organization_id)
      OR EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = organization_id AND o.owner_user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS notifications_own_read ON public.notifications;
CREATE POLICY notifications_own_read ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid());

-- Per company: which events also go by e-mail ({"sale_created": false, ...}). Missing key = the event's default.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS notification_email_prefs jsonb NOT NULL DEFAULT '{}'::jsonb;
