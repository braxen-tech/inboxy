-- Instagram Direct, Messenger and e-mail (Gmail) as native channels, next to WhatsApp Cloud, Telegram and the site chat.
-- Credentials stay encrypted inside channel_connections.config (ENCRYPTION_KEY), like the other channels.

ALTER TABLE public.channel_connections DROP CONSTRAINT IF EXISTS channel_connections_channel_check;
ALTER TABLE public.channel_connections ADD CONSTRAINT channel_connections_channel_check
  CHECK (channel IN ('whatsapp_cloud', 'telegram', 'web', 'instagram', 'messenger', 'email'));

ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_channel_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_channel_check
  CHECK (channel IN ('chatwoot', 'whatsapp_cloud', 'telegram', 'web', 'instagram', 'messenger', 'email'));

-- Gmail push notifications name the mailbox, not the company: find its connection by address (stored lowercase).
CREATE INDEX IF NOT EXISTS idx_channel_connections_email_address
  ON public.channel_connections ((config->>'email_address'))
  WHERE channel = 'email';
