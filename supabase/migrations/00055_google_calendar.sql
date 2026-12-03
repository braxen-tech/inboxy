-- Google Calendar replaces Cal.com for scheduling.
-- Google Calendar is the source of truth for what is booked; Inboxy only stores the rules
-- (working hours, duration, capacity per time slot) and a log of the bookings it made.
-- Cal.com columns on organizations/course_lessons are kept (no destructive change).

CREATE TABLE IF NOT EXISTS public.calendar_connections (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider             text NOT NULL DEFAULT 'google' CHECK (provider IN ('google')),
  status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'error')),
  account_email        text,
  calendar_id          text NOT NULL DEFAULT 'primary',
  refresh_token_enc    text NOT NULL,
  timezone             text NOT NULL DEFAULT 'America/Sao_Paulo',
  -- {"1":[{"start":"09:00","end":"18:00"}], ...} keyed by weekday (0 = Sunday).
  working_hours        jsonb NOT NULL DEFAULT
    '{"1":[{"start":"09:00","end":"18:00"}],"2":[{"start":"09:00","end":"18:00"}],"3":[{"start":"09:00","end":"18:00"}],"4":[{"start":"09:00","end":"18:00"}],"5":[{"start":"09:00","end":"18:00"}]}'::jsonb,
  duration_minutes     integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 720),
  buffer_minutes       integer NOT NULL DEFAULT 0 CHECK (buffer_minutes BETWEEN 0 AND 240),
  capacity             integer NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 100),
  min_notice_minutes   integer NOT NULL DEFAULT 60 CHECK (min_notice_minutes BETWEEN 0 AND 43200),
  -- Short lock so two bookings of the same company are checked against Google one at a time.
  booking_lock_until   timestamptz,
  last_error           text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_updated_at_calendar_connections ON public.calendar_connections;
CREATE TRIGGER set_updated_at_calendar_connections
  BEFORE UPDATE ON public.calendar_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS calendar_connections_admin_all ON public.calendar_connections;
CREATE POLICY calendar_connections_admin_all ON public.calendar_connections
  FOR ALL TO authenticated
  USING (public.is_org_admin(organization_id))
  WITH CHECK (public.is_org_admin(organization_id));

-- Log of bookings made through Inboxy (AI or mentoring). Availability is always read from Google.
CREATE TABLE IF NOT EXISTS public.appointments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id  uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  contact_id       uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  service_id       uuid REFERENCES public.services(id) ON DELETE SET NULL,
  google_event_id  text NOT NULL,
  event_url        text,
  start_at         timestamptz NOT NULL,
  end_at           timestamptz NOT NULL,
  attendee_name    text,
  attendee_email   text,
  created_by       text NOT NULL DEFAULT 'ai',
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, google_event_id)
);
CREATE INDEX IF NOT EXISTS idx_appointments_org_start ON public.appointments (organization_id, start_at);
CREATE INDEX IF NOT EXISTS idx_appointments_contact ON public.appointments (contact_id);

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointments_admin_read ON public.appointments;
CREATE POLICY appointments_admin_read ON public.appointments
  FOR SELECT TO authenticated
  USING (public.is_org_admin(organization_id));

-- Optional per-service duration (falls back to calendar_connections.duration_minutes).
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 5 AND 720);
