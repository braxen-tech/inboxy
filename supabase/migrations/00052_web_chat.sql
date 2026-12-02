-- Website chat widget: a third native channel ("web") next to WhatsApp Cloud and Telegram.

ALTER TABLE public.channel_connections DROP CONSTRAINT IF EXISTS channel_connections_channel_check;
ALTER TABLE public.channel_connections ADD CONSTRAINT channel_connections_channel_check
  CHECK (channel IN ('whatsapp_cloud', 'telegram', 'web'));

ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_channel_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_channel_check
  CHECK (channel IN ('chatwoot', 'whatsapp_cloud', 'telegram', 'web'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_channel_connections_web_key
  ON public.channel_connections ((config->>'public_key'))
  WHERE channel = 'web';

-- One row per website visitor (browser). The token is only stored hashed.
CREATE TABLE IF NOT EXISTS public.web_chat_sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id    uuid NOT NULL REFERENCES public.channel_connections(id) ON DELETE CASCADE,
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  token_hash       text NOT NULL,
  ip_hash          text,
  user_agent       text,
  page_url         text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_chat_sessions_ip
  ON public.web_chat_sessions (connection_id, ip_hash, created_at DESC);
ALTER TABLE public.web_chat_sessions ENABLE ROW LEVEL SECURITY;
-- No client policies: only the server (service role) reads or writes sessions.
