-- 마라톤 일정 자동 동기화 컬럼
-- 기존 center_marathon_events 테이블에 수집 필드를 추가합니다.
-- Supabase SQL Editor에서 실행하세요.

ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS source_key TEXT;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS distances TEXT[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS registration_period TEXT;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS homepage_url TEXT;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS detail_url TEXT;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS organizer TEXT;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS is_manual BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.center_marathon_events
  ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;

-- 이미 등록된 대회는 관리자 일정으로 보고, 첫 자동 동기화가 덮어쓰지 않게 합니다.
UPDATE public.center_marathon_events
SET is_manual = true
WHERE source_key IS NULL
  AND is_manual = false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'center_marathon_events_status_check'
  ) THEN
    ALTER TABLE public.center_marathon_events
      ADD CONSTRAINT center_marathon_events_status_check
      CHECK (status IN ('open', 'closed', 'cancelled', 'unknown'));
  END IF;
END $$;

-- 빈 키는 NULL로 맞춰 일반 유니크 인덱스와 충돌하지 않게 합니다.
UPDATE public.center_marathon_events
SET source_key = NULL
WHERE source_key IS NOT NULL
  AND length(trim(source_key)) = 0;

CREATE UNIQUE INDEX IF NOT EXISTS center_marathon_events_source_key_uidx
  ON public.center_marathon_events (source_key)
  WHERE source_key IS NOT NULL AND length(trim(source_key)) > 0;

-- PostgREST upsert(onConflict: source_key) 는 WHERE 없는 유니크 인덱스가 필요합니다.
-- PostgreSQL 유니크 인덱스는 NULL을 여러 개 허용하므로 수동 등록 대회와 함께 둘 수 있습니다.
CREATE UNIQUE INDEX IF NOT EXISTS center_marathon_events_source_key_uq
  ON public.center_marathon_events (source_key);

CREATE INDEX IF NOT EXISTS center_marathon_events_status_idx
  ON public.center_marathon_events (status);

COMMENT ON COLUMN public.center_marathon_events.source_key IS '자동 수집 중복 방지 키 (roadrun:{event_id} 또는 gorunning:{id})';
COMMENT ON COLUMN public.center_marathon_events.distances IS '대회 종목 배열';
COMMENT ON COLUMN public.center_marathon_events.registration_period IS '접수 기간 원문';
COMMENT ON COLUMN public.center_marathon_events.status IS '접수 상태 open/closed/cancelled/unknown';
COMMENT ON COLUMN public.center_marathon_events.homepage_url IS '공식 신청 페이지';
COMMENT ON COLUMN public.center_marathon_events.detail_url IS '고러닝 등 상세 페이지';
COMMENT ON COLUMN public.center_marathon_events.is_manual IS '관리자가 직접 등록·수정한 대회. 자동 동기화에서 유지';
COMMENT ON COLUMN public.center_marathon_events.synced_at IS '마지막 자동 동기화 시각';

NOTIFY pgrst, 'reload schema';
