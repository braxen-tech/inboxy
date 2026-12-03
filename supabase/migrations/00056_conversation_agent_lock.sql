-- One AI run at a time per conversation (replaces Inngest's per-conversation concurrency limit).
-- Set by the process-message workflow step, cleared when the run ends; expires on its own if a run dies.
alter table public.conversations add column if not exists agent_lock_until timestamptz;
