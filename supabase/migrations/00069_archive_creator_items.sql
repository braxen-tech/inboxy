-- Deleting a product or course used to cascade into purchases and enrollments, so buyers lost what they paid for.
-- Items that were sold are now archived (hidden from the dashboard and the store) and keep their buyers' access.
alter table public.digital_products add column if not exists archived_at timestamptz;
alter table public.courses add column if not exists archived_at timestamptz;

create index if not exists idx_digital_products_org_live
  on public.digital_products (organization_id) where archived_at is null;
create index if not exists idx_courses_org_live
  on public.courses (organization_id) where archived_at is null;
