-- Google Calendar 앱 삭제 톰스톤 + 수업/회차 이벤트 링크
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 적용 전에도 앱은 google_calendar_push_deletes 폴백으로 동작합니다.

CREATE TABLE IF NOT EXISTS public.google_deleted_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id TEXT NOT NULL,
  google_event_id TEXT,
  google_calendar_id TEXT,
  occurrence_date DATE,
  recurring_master_id TEXT,
  deleted_in_app_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS google_deleted_events_event_uidx
  ON public.google_deleted_events (google_calendar_id, google_event_id)
  WHERE google_event_id IS NOT NULL AND google_calendar_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS google_deleted_events_lesson_occurrence_uidx
  ON public.google_deleted_events (lesson_id, COALESCE(occurrence_date, DATE '1970-01-01'));

CREATE INDEX IF NOT EXISTS google_deleted_events_deleted_at_idx
  ON public.google_deleted_events (deleted_in_app_at DESC);

ALTER TABLE public.google_deleted_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.google_calendar_event_links (
  lesson_id TEXT NOT NULL,
  occurrence_date DATE NOT NULL,
  google_event_id TEXT NOT NULL,
  google_calendar_id TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, occurrence_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS google_calendar_event_links_event_uidx
  ON public.google_calendar_event_links (google_calendar_id, google_event_id);

ALTER TABLE public.google_calendar_event_links ENABLE ROW LEVEL SECURITY;
