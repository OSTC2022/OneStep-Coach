-- =============================================================================
-- 011_crew_roles_training_marathon.sql
-- 크루허브(CrewHub) — 크루장 위임 · 운영진 임명 · 주간 훈련표 · 대회 일정
--   · 기존 crew_* 테이블과 같은 원칙: RLS ON + 정책 없음 + anon/authenticated REVOKE
--     → 앱 서버(service role)만 접근. (PostgREST RPC 도 service role 서버에서만 호출)
--   · 재실행 안전 (idempotent)
-- =============================================================================

-- ─────────────────────────────────────────────────────────────
-- 1. 크루장 위임 — crews.owner_member_id + 원자적 역할 변경 RPC
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.crews
  ADD COLUMN IF NOT EXISTS owner_member_id UUID REFERENCES public.crew_members(id) ON DELETE SET NULL;

-- 기존 크루장(crew_role = 'owner') 백필
UPDATE public.crews c
   SET owner_member_id = m.id
  FROM public.crew_members m
 WHERE m.crew_id = c.id
   AND m.crew_role = 'owner'
   AND c.owner_member_id IS NULL;

CREATE INDEX IF NOT EXISTS crews_owner_member_idx ON public.crews (owner_member_id);

COMMENT ON COLUMN public.crews.owner_member_id IS '현재 크루장(crew_members.id) — crew_members.crew_role = owner 와 항상 함께 갱신';

-- 크루장 위임(넘기기): 이전 크루장은 운영진/일반 크루원으로, 대상은 크루장으로 — 한 트랜잭션(함수) 안에서 원자적 갱신
CREATE OR REPLACE FUNCTION public.crew_transfer_owner(
  p_crew_id UUID,
  p_actor_member_id UUID,
  p_target_member_id UUID,
  p_demote_to TEXT DEFAULT 'manager'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_crew public.crews%ROWTYPE;
  v_actor public.crew_members%ROWTYPE;
  v_target public.crew_members%ROWTYPE;
  v_demote TEXT;
BEGIN
  v_demote := CASE WHEN p_demote_to IN ('manager', 'member') THEN p_demote_to ELSE 'manager' END;

  SELECT * INTO v_crew FROM public.crews WHERE id = p_crew_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CREW_NOT_FOUND';
  END IF;

  SELECT * INTO v_actor FROM public.crew_members WHERE id = p_actor_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND';
  END IF;

  -- 현재 크루장 본인 또는 플랫폼 총괄 관리자만 위임 가능
  IF NOT (
    v_actor.platform_role = 'admin'
    OR (
      v_actor.crew_id = p_crew_id
      AND (v_actor.crew_role = 'owner' OR v_crew.owner_member_id = v_actor.id)
    )
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED';
  END IF;

  SELECT * INTO v_target
    FROM public.crew_members
   WHERE id = p_target_member_id
     AND crew_id = p_crew_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_MEMBER';
  END IF;

  IF v_target.id = v_crew.owner_member_id OR v_target.crew_role = 'owner' THEN
    RAISE EXCEPTION 'ALREADY_OWNER';
  END IF;

  -- 기존 크루장(크루장 역할 또는 owner_member_id) → 운영진/일반 크루원으로 전환
  UPDATE public.crew_members
     SET crew_role = v_demote,
         updated_at = now()
   WHERE crew_id = p_crew_id
     AND id <> p_target_member_id
     AND (crew_role = 'owner' OR id = v_crew.owner_member_id);

  -- 새 크루장
  UPDATE public.crew_members
     SET crew_role = 'owner',
         updated_at = now()
   WHERE id = p_target_member_id;

  UPDATE public.crews
     SET owner_member_id = p_target_member_id,
         updated_at = now()
   WHERE id = p_crew_id;

  RETURN jsonb_build_object(
    'ok', true,
    'crew_id', p_crew_id,
    'owner_member_id', p_target_member_id,
    'owner_name', v_target.name,
    'demoted_to', v_demote
  );
END;
$$;

-- 운영진 임명/해제: 크루장(또는 플랫폼 총괄 관리자)만 — 크루장 본인은 이 함수로 바꿀 수 없다
CREATE OR REPLACE FUNCTION public.crew_set_member_role(
  p_crew_id UUID,
  p_actor_member_id UUID,
  p_target_member_id UUID,
  p_role TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_crew public.crews%ROWTYPE;
  v_actor public.crew_members%ROWTYPE;
  v_target public.crew_members%ROWTYPE;
BEGIN
  IF p_role NOT IN ('manager', 'member') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;

  SELECT * INTO v_crew FROM public.crews WHERE id = p_crew_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CREW_NOT_FOUND';
  END IF;

  SELECT * INTO v_actor FROM public.crew_members WHERE id = p_actor_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACTOR_NOT_FOUND';
  END IF;

  IF NOT (
    v_actor.platform_role = 'admin'
    OR (
      v_actor.crew_id = p_crew_id
      AND (v_actor.crew_role = 'owner' OR v_crew.owner_member_id = v_actor.id)
    )
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED';
  END IF;

  SELECT * INTO v_target
    FROM public.crew_members
   WHERE id = p_target_member_id
     AND crew_id = p_crew_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_MEMBER';
  END IF;

  IF v_target.crew_role = 'owner' OR v_crew.owner_member_id = v_target.id THEN
    RAISE EXCEPTION 'CANNOT_CHANGE_OWNER';
  END IF;

  UPDATE public.crew_members
     SET crew_role = p_role,
         updated_at = now()
   WHERE id = p_target_member_id;

  RETURN jsonb_build_object(
    'ok', true,
    'crew_id', p_crew_id,
    'member_id', p_target_member_id,
    'member_name', v_target.name,
    'role', p_role
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. 주간 훈련표 (크루별 · 주간 월~일)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_training_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  schedule_date DATE NOT NULL,
  weekday SMALLINT NOT NULL CHECK (weekday >= 0 AND weekday <= 6),
  training_summary TEXT NOT NULL DEFAULT '',
  training_time TEXT,
  target_distance TEXT NOT NULL DEFAULT '',
  target_pace TEXT NOT NULL DEFAULT '',
  location_label TEXT NOT NULL DEFAULT '',
  map_url TEXT NOT NULL DEFAULT '',
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_training_days_crew_date_key UNIQUE (crew_id, schedule_date)
);

CREATE INDEX IF NOT EXISTS crew_training_days_crew_date_idx
  ON public.crew_training_days (crew_id, schedule_date);

COMMENT ON TABLE public.crew_training_days IS '크루 주간 훈련표 (날짜별 1행 — 월~일, weekday 0=월 … 6=일)';
COMMENT ON COLUMN public.crew_training_days.training_time IS '훈련 시각 — "19:00" 또는 "19:00,21:00" (쉼표 구분)';
COMMENT ON COLUMN public.crew_training_days.target_distance IS '목표 거리 (예: 10km)';
COMMENT ON COLUMN public.crew_training_days.target_pace IS '목표 페이스 (예: 5''30"/km)';
COMMENT ON COLUMN public.crew_training_days.map_url IS '지도 URL 또는 장소 검색어 (선택)';
COMMENT ON COLUMN public.crew_training_days.is_hidden IS '크루원 화면에서 숨김 여부';

CREATE TABLE IF NOT EXISTS public.crew_training_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  day_id UUID NOT NULL REFERENCES public.crew_training_days(id) ON DELETE CASCADE,
  schedule_date DATE NOT NULL,
  weekday SMALLINT NOT NULL CHECK (weekday >= 0 AND weekday <= 6),
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_training_signups_day_member_key UNIQUE (day_id, member_id)
);

CREATE INDEX IF NOT EXISTS crew_training_signups_crew_date_idx
  ON public.crew_training_signups (crew_id, schedule_date);
CREATE INDEX IF NOT EXISTS crew_training_signups_day_idx
  ON public.crew_training_signups (day_id, created_at);

COMMENT ON TABLE public.crew_training_signups IS '주간 훈련표 요일별 참여 신청';

CREATE TABLE IF NOT EXISTS public.crew_training_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  location_label TEXT NOT NULL DEFAULT '',
  map_url TEXT NOT NULL DEFAULT '',
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_training_places_crew_label_url_key UNIQUE (crew_id, location_label, map_url)
);

CREATE INDEX IF NOT EXISTS crew_training_places_crew_saved_idx
  ON public.crew_training_places (crew_id, saved_at DESC);

COMMENT ON TABLE public.crew_training_places IS '크루 자주 가는 훈련 장소(지도 URL 포함) 저장 목록';

CREATE TABLE IF NOT EXISTS public.crew_training_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  week_start_date DATE,
  is_template BOOLEAN NOT NULL DEFAULT false,
  days JSONB NOT NULL DEFAULT '[]'::jsonb,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS crew_training_snapshots_crew_week_uidx
  ON public.crew_training_snapshots (crew_id, week_start_date)
  WHERE is_template = false AND week_start_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_training_snapshots_crew_idx
  ON public.crew_training_snapshots (crew_id, is_template, saved_at DESC);

COMMENT ON TABLE public.crew_training_snapshots IS '크루 주간 훈련표 저장 이력(주차 스냅샷) + 자주 쓰는 훈련 세트(템플릿)';

-- ─────────────────────────────────────────────────────────────
-- 3. 대회 일정 (크루별) + 종목별 참가 신청
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_marathon_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  event_date DATE NOT NULL,
  location_label TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  registration_url TEXT NOT NULL DEFAULT '',
  registration_end_date DATE,
  distances TEXT[] NOT NULL DEFAULT '{}'::text[],
  notes TEXT NOT NULL DEFAULT '',
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.crew_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crew_marathon_events_crew_date_idx
  ON public.crew_marathon_events (crew_id, event_date ASC);

COMMENT ON TABLE public.crew_marathon_events IS '크루 대회 일정 (크루장·운영진이 등록/관리)';
COMMENT ON COLUMN public.crew_marathon_events.distances IS '대회 선택 가능 종목 — {5km,10km,half,full}';
COMMENT ON COLUMN public.crew_marathon_events.registration_url IS '공식 참가신청 링크 (선택)';
COMMENT ON COLUMN public.crew_marathon_events.registration_end_date IS '참가신청 마감일 (선택)';

CREATE TABLE IF NOT EXISTS public.crew_marathon_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.crew_marathon_events(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  distances JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_marathon_signups_event_member_key UNIQUE (event_id, member_id)
);

CREATE INDEX IF NOT EXISTS crew_marathon_signups_crew_idx
  ON public.crew_marathon_signups (crew_id, event_id);
CREATE INDEX IF NOT EXISTS crew_marathon_signups_event_idx
  ON public.crew_marathon_signups (event_id, created_at);

COMMENT ON TABLE public.crew_marathon_signups IS '크루 대회별 참가 신청 + 선택 종목 배열 (["5km","10km","half","full"])';

-- ─────────────────────────────────────────────────────────────
-- 4. RLS·권한 — 전면 차단 (앱 서버 service role 만 접근)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.crew_training_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_training_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_training_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_training_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_marathon_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_marathon_signups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crew_training_days FROM anon, authenticated;
REVOKE ALL ON public.crew_training_signups FROM anon, authenticated;
REVOKE ALL ON public.crew_training_places FROM anon, authenticated;
REVOKE ALL ON public.crew_training_snapshots FROM anon, authenticated;
REVOKE ALL ON public.crew_marathon_events FROM anon, authenticated;
REVOKE ALL ON public.crew_marathon_signups FROM anon, authenticated;

REVOKE ALL ON FUNCTION public.crew_transfer_owner(UUID, UUID, UUID, TEXT) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.crew_set_member_role(UUID, UUID, UUID, TEXT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crew_transfer_owner(UUID, UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.crew_set_member_role(UUID, UUID, UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
