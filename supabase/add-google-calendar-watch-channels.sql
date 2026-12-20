-- Google Calendar 캘린더별 Watch 채널 + 푸시 재시도
-- Supabase SQL Editor에서 실행 (재실행 안전)

ALTER TABLE public.google_calendar_mappings
  ADD COLUMN IF NOT EXISTS watch_channel_id TEXT,
  ADD COLUMN IF NOT EXISTS watch_resource_id TEXT,
  ADD COLUMN IF NOT EXISTS watch_expiration TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS watch_token TEXT,
  ADD COLUMN IF NOT EXISTS sync_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS google_calendar_mappings_watch_channel_uidx
  ON public.google_calendar_mappings (watch_channel_id)
  WHERE watch_channel_id IS NOT NULL;

-- 기존 google_calendar_sync 1·2번 채널을 매핑 행으로 옮긴다.
UPDATE public.google_calendar_mappings m
SET
  google_calendar_id = s.calendar_id,
  watch_channel_id = COALESCE(m.watch_channel_id, s.watch_channel_id),
  watch_resource_id = COALESCE(m.watch_resource_id, s.watch_resource_id),
  watch_expiration = COALESCE(m.watch_expiration, s.watch_expiration),
  sync_token = COALESCE(m.sync_token, s.sync_token),
  updated_at = now()
FROM public.google_calendar_sync s
WHERE s.id = 'default'
  AND m.center_id = 'default'
  AND m.calendar_name = '수업'
  AND s.calendar_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.google_calendar_mappings other
    WHERE other.center_id = 'default'
      AND other.google_calendar_id = s.calendar_id
      AND other.id <> m.id
  );

UPDATE public.google_calendar_mappings m
SET
  google_calendar_id = s.calendar_id_2,
  watch_channel_id = COALESCE(m.watch_channel_id, s.watch_channel_id_2),
  watch_resource_id = COALESCE(m.watch_resource_id, s.watch_resource_id_2),
  watch_expiration = COALESCE(m.watch_expiration, s.watch_expiration_2),
  sync_token = COALESCE(m.sync_token, s.sync_token_2),
  updated_at = now()
FROM public.google_calendar_sync s
WHERE s.id = 'default'
  AND m.center_id = 'default'
  AND m.calendar_name = '수업2'
  AND s.calendar_id_2 IS NOT NULL;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS google_push_status TEXT,
  ADD COLUMN IF NOT EXISTS google_push_error TEXT,
  ADD COLUMN IF NOT EXISTS google_push_attempted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS lessons_google_push_retry_idx
  ON public.lessons (google_push_status)
  WHERE google_push_status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS public.google_calendar_push_deletes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id TEXT NOT NULL,
  google_event_id TEXT NOT NULL,
  google_calendar_id TEXT NOT NULL,
  google_account_id TEXT,
  last_error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS google_calendar_push_deletes_event_uidx
  ON public.google_calendar_push_deletes (google_calendar_id, google_event_id);

ALTER TABLE public.google_calendar_push_deletes ENABLE ROW LEVEL SECURITY;
