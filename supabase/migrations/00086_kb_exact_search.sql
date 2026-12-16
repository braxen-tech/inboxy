-- Knowledge base: exact search per company, and the long written knowledge base indexed like a document.
--
-- 1. Exact search inside each company instead of the global ivfflat index.
--
-- The ivfflat index (00013) was built on an empty table and is shared by every company. Postgres walked it
-- first and filtered by organization_id afterwards, so a company with few chunks often got fewer (or no)
-- matches than asked. Each company has at most a few thousand chunks: ordering them by distance through
-- kb_chunks_org_idx is exact and still takes milliseconds. Additive in effect (no data changes).

DROP INDEX IF EXISTS public.kb_chunks_embedding_idx;

-- 2. A written knowledge base (Instructions screen) longer than the prompt limit is also indexed as a hidden
--    document (source = 'inline'), so the AI searches it instead of receiving all of it on every reply.
--    content_hash skips re-indexing when the text did not change. One per company.
ALTER TABLE public.kb_documents
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'inline')),
  ADD COLUMN IF NOT EXISTS content_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS kb_documents_one_inline_per_org
  ON public.kb_documents (organization_id) WHERE source = 'inline';
