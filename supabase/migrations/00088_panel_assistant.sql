-- Panel assistant: the AI the company's team talks to inside the dashboard (not the agent that serves customers).
-- One thread per conversation, private to the person who started it. Messages are AI SDK UIMessages (parts as jsonb).
-- Long threads keep a running summary of the older messages so the prompt stays small.
-- Additive. Writes go through the service role after the authorization check (src/app/api/assistant).

CREATE TABLE IF NOT EXISTS public.assistant_threads (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title            text NOT NULL DEFAULT 'Nova conversa' CHECK (char_length(title) BETWEEN 1 AND 120),
  -- Summary of every message before `summary_until` (created_at of the last summarized message).
  summary          text CHECK (summary IS NULL OR char_length(summary) <= 8000),
  summary_until    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assistant_threads_user_idx
  ON public.assistant_threads (organization_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.assistant_messages (
  -- UIMessage id from the AI SDK (text), unique within the thread.
  id               text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 100),
  thread_id        uuid NOT NULL REFERENCES public.assistant_threads(id) ON DELETE CASCADE,
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role             text NOT NULL CHECK (role IN ('user', 'assistant')),
  parts            jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Tokens of the model call that produced an assistant message (cost tracking).
  input_tokens     integer,
  output_tokens    integer,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, id)
);

CREATE INDEX IF NOT EXISTS assistant_messages_thread_idx
  ON public.assistant_messages (thread_id, created_at);
-- Monthly quota: questions asked by the company this month.
CREATE INDEX IF NOT EXISTS assistant_messages_quota_idx
  ON public.assistant_messages (organization_id, created_at)
  WHERE role = 'user';

ALTER TABLE public.assistant_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;

-- Reads: only your own threads, and only while you are on the company's team.
DROP POLICY IF EXISTS assistant_threads_own_read ON public.assistant_threads;
CREATE POLICY assistant_threads_own_read ON public.assistant_threads
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_org_member(organization_id));

DROP POLICY IF EXISTS assistant_messages_own_read ON public.assistant_messages;
CREATE POLICY assistant_messages_own_read ON public.assistant_messages
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_org_member(organization_id));
