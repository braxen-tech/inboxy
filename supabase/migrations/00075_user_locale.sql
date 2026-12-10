-- Preferred language of each user (dashboard and e-mails). Saved when they switch it in the app.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'pt'
  CHECK (locale IN ('pt', 'en'));
