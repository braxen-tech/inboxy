-- RLS was never turned on by a migration for these tables (production had it enabled by hand; a database built
-- from migrations, like staging, left them readable and writable with the public anon key).
-- Idempotent: enabling RLS again is a no-op.

-- Server-only tables: no policies, so only the service role (which bypasses RLS) can read or write them.
alter table public.audit_log enable row level security;
alter table public.webhook_failures enable row level security;
alter table public.processed_webhook_events enable row level security;

-- Store tables: their org_owner_* policies (00043, 00044) now actually apply.
alter table public.store_banners enable row level security;
alter table public.store_discounts enable row level security;
