-- Content of the creator's site beyond the product blocks: hero headline, about, testimonials, FAQ and guarantee.
-- Edited in Loja → Conteúdo; read by the public store (/s/{slug}) and its sales pages.
alter table public.organizations add column if not exists store_sections jsonb not null default '{}'::jsonb;
