-- Notifications at scale. Additive.
-- 1. attempts: e-mail tries so far (each e-mail retries alone, with a backoff, up to a limit).
-- 2. Index for the hourly burst check (same company, kind and recipient) and the digest lookup.
-- 3. Realtime: the bell hears new notices as they are inserted (RLS still applies: only the recipient's own rows).

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS notifications_burst_idx
  ON public.notifications (organization_id, event_type, recipient_email, created_at DESC)
  WHERE channel = 'email';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;
