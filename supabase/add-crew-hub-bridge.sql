-- =============================================================================
-- 크루대항전(Crew Battle) 플랫폼 — crew_* 스키마
--   운영: OSA-Booster 프로젝트의 booster-crew 앱 (osa-booster.vercel.app)
--   DB  : 원스텝(onesteptc.com)과 같은 Supabase(canter official) 안이지만
--         원스텝 테이블(members / mileage_logs / running_league_* /
--         garmin_connections 등)과 FK·트리거·뷰 어느 것도 공유하지 않는
--         완전히 독립된 crew_* 테이블만 만든다.
--   · Supabase SQL Editor / Management API에서 실행 (재실행 안전)
--   · RLS ON + 정책 없음 + anon/authenticated REVOKE → 앱 서버(service role)만 접근
-- =============================================================================

-- ─────────────────────────────────────────────────────────────
-- 1. 크루 + 월 구독 상태
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tagline TEXT,
  color TEXT NOT NULL DEFAULT '#ff6a2a',
  invite_code TEXT NOT NULL UNIQUE DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  plan TEXT NOT NULL DEFAULT 'basic' CHECK (plan IN ('basic', 'standard', 'pro')),
  subscription_status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (subscription_status IN ('trialing', 'active', 'canceled', 'past_due')),
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crew_subscription_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'created_trial', 'plan_changed', 'activated', 'cancel_scheduled',
    'cancel_revoked', 'canceled', 'status_changed'
  )),
  plan TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_subscription_events_crew_idx
  ON public.crew_subscription_events (crew_id, created_at DESC);

-- ─────────────────────────────────────────────────────────────
-- 2. 시즌(대항전) + 시즌 기본 룰
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  allowed_types TEXT[] NOT NULL DEFAULT ARRAY['OUTDOOR_RUN', 'TREADMILL_RUN', 'TRAIL_RUN', 'TRACK_RUN']::TEXT[],
  min_distance_km NUMERIC(6, 2) NOT NULL DEFAULT 1,
  daily_max_km NUMERIC(6, 2) NOT NULL DEFAULT 20,
  weekend_bonus_multiplier NUMERIC(4, 2) NOT NULL DEFAULT 1.2,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 시즌 참전 크루 + 크루별 룰 오버라이드(비우면 시즌 기본 룰 사용)
CREATE TABLE IF NOT EXISTS public.crew_season_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.crew_seasons(id) ON DELETE CASCADE,
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  team_target_km NUMERIC(8, 2) NOT NULL DEFAULT 200,
  allowed_types TEXT[],
  min_distance_km NUMERIC(6, 2),
  daily_max_km NUMERIC(6, 2),
  weekend_bonus_multiplier NUMERIC(4, 2),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_season_entries_season_crew_key UNIQUE (season_id, crew_id)
);
CREATE INDEX IF NOT EXISTS crew_season_entries_crew_idx
  ON public.crew_season_entries (crew_id);

-- ─────────────────────────────────────────────────────────────
-- 3. 크루 내부 팀 (A팀 vs B팀)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#ff6a2a',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_teams_crew_name_key UNIQUE (crew_id, name)
);
CREATE INDEX IF NOT EXISTS crew_teams_crew_idx ON public.crew_teams (crew_id);

-- ─────────────────────────────────────────────────────────────
-- 4. 크루원 (간편 가입/로그인: 이름 + 전화번호)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  team_id UUID REFERENCES public.crew_teams(id) ON DELETE SET NULL,
  crew_role TEXT NOT NULL DEFAULT 'member' CHECK (crew_role IN ('owner', 'manager', 'member')),
  platform_role TEXT NOT NULL DEFAULT 'member' CHECK (platform_role IN ('member', 'admin')),
  session_token TEXT,
  garmin_link_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_members_name_phone_key UNIQUE (name, phone)
);
CREATE UNIQUE INDEX IF NOT EXISTS crew_members_session_token_idx
  ON public.crew_members (session_token) WHERE session_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_members_crew_idx ON public.crew_members (crew_id);
CREATE INDEX IF NOT EXISTS crew_members_team_idx ON public.crew_members (team_id);

-- ─────────────────────────────────────────────────────────────
-- 5. 크루대항전 가민 연결 (원스텝 garmin_connections 와 별개 테이블)
--    같은 garmin_user_id 가 양쪽 테이블에 각각 존재할 수 있다 (양쪽 연동).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_garmin_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  garmin_user_id TEXT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  refresh_token_expires_at TIMESTAMPTZ,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_garmin_connections_member_id_key UNIQUE (member_id),
  CONSTRAINT crew_garmin_connections_garmin_user_id_key UNIQUE (garmin_user_id)
);
CREATE INDEX IF NOT EXISTS crew_garmin_connections_garmin_user_id_idx
  ON public.crew_garmin_connections (garmin_user_id);

-- ─────────────────────────────────────────────────────────────
-- 6. 크루대항전 마일리지 기록 (가민 자동 / 직접 입력)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crew_mileage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  season_id UUID REFERENCES public.crew_seasons(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.crew_teams(id) ON DELETE SET NULL,
  activity_date DATE NOT NULL,
  distance_km NUMERIC(8, 2) NOT NULL,
  credited_km NUMERIC(8, 2) NOT NULL DEFAULT 0,
  duration_seconds INTEGER,
  activity_type TEXT NOT NULL DEFAULT 'OUTDOOR_RUN',
  raw_activity_type TEXT,
  memo TEXT,
  source TEXT NOT NULL CHECK (source IN ('garmin', 'manual')),
  garmin_summary_id TEXT,
  verification_status TEXT NOT NULL DEFAULT 'manual'
    CHECK (verification_status IN ('garmin_verified', 'manual')),
  rule_note TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 같은 가민 활동(summaryId)은 한 번만 적재 (웹훅 재전송·수동 수정 푸시 중복 방지)
CREATE UNIQUE INDEX IF NOT EXISTS crew_mileage_logs_garmin_summary_uidx
  ON public.crew_mileage_logs (garmin_summary_id) WHERE garmin_summary_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_mileage_logs_member_date_idx
  ON public.crew_mileage_logs (member_id, activity_date);
CREATE INDEX IF NOT EXISTS crew_mileage_logs_crew_idx
  ON public.crew_mileage_logs (crew_id, activity_date);
CREATE INDEX IF NOT EXISTS crew_mileage_logs_season_idx
  ON public.crew_mileage_logs (season_id);
CREATE INDEX IF NOT EXISTS crew_mileage_logs_created_at_idx
  ON public.crew_mileage_logs (created_at DESC);

-- ─────────────────────────────────────────────────────────────
-- 7. RLS — 전면 차단 (service role 만 접근)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.crews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_season_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_garmin_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_mileage_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crews FROM anon, authenticated;
REVOKE ALL ON public.crew_subscription_events FROM anon, authenticated;
REVOKE ALL ON public.crew_seasons FROM anon, authenticated;
REVOKE ALL ON public.crew_season_entries FROM anon, authenticated;
REVOKE ALL ON public.crew_teams FROM anon, authenticated;
REVOKE ALL ON public.crew_members FROM anon, authenticated;
REVOKE ALL ON public.crew_garmin_connections FROM anon, authenticated;
REVOKE ALL ON public.crew_mileage_logs FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
