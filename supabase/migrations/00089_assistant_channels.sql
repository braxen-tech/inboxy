-- Panel assistant threads are channel-agnostic: the dashboard is the first channel; a person's own WhatsApp or
-- Telegram can be linked later and talk to the same assistant (same skills, same authorization).
-- Additive.

ALTER TABLE public.assistant_threads
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'web'
    CHECK (channel IN ('web', 'whatsapp', 'telegram')),
  -- The chat on the external channel (e.g. the Telegram chat id); null on the web.
  ADD COLUMN IF NOT EXISTS external_chat_id text
    CHECK (external_chat_id IS NULL OR char_length(external_chat_id) BETWEEN 1 AND 200);

CREATE INDEX IF NOT EXISTS assistant_threads_external_idx
  ON public.assistant_threads (organization_id, channel, external_chat_id, updated_at DESC)
  WHERE external_chat_id IS NOT NULL;
