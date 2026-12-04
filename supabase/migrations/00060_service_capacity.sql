-- Places per time slot per service: a consultation takes 1 client at a time, a group class can take 10.
-- Null = the calendar's "vagas por horário" (calendar_connections.capacity). Additive only.

alter table public.services
  add column if not exists capacity integer;

alter table public.services drop constraint if exists services_capacity_check;
alter table public.services add constraint services_capacity_check
  check (capacity is null or capacity between 1 and 100);
