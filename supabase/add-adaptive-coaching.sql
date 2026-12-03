-- ONE STEP ADAPTIVE COACHING — 신규 테이블 마이그레이션
--
-- 적용 방법: Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run.
-- - 모든 테이블은 ac_ 접두어를 사용하며 기존 테이블은 변경하지 않습니다.
-- - RLS: 관리자(public.is_admin())만 접근. 회원 노출이 필요하면 별도 정책을 추가하세요.
-- - 여러 번 실행해도 안전하도록 IF NOT EXISTS / DROP POLICY IF EXISTS 사용.

-- ─────────────────────────────────────────────────────────────
-- 1. 처방 기준 설정 (관리자 편집 가능, 단일 행 또는 버전별)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_settings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL DEFAULT 'default' UNIQUE,
  settings    jsonb NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  updated_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- 2. 회원 코칭 프로필 (기존 members 와 1:1, 코칭 전용 입력값)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_member_profiles (
  member_id        uuid PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  group_name       text,
  gender           text CHECK (gender IN ('M', 'F')),
  running_years    numeric,
  sessions_per_week smallint CHECK (sessions_per_week BETWEEN 0 AND 7),
  available_days   smallint[] NOT NULL DEFAULT '{}',   -- 0=월 … 6=일
  minutes_per_day  integer,
  records          jsonb NOT NULL DEFAULT '{}'::jsonb, -- {pb5kSec, pb10kSec, ...}
  recent_race      jsonb,
  avg_weekly_km_4w numeric,
  longest_run_km   numeric,
  avg_hr           integer,
  max_hr           integer,
  vo2max           numeric,
  goal             jsonb NOT NULL DEFAULT '{}'::jsonb, -- {event, raceName, raceDate, goalTimeSec}
  condition        jsonb NOT NULL DEFAULT '{}'::jsonb, -- {sleepHours, fatigue, pain, ...}
  override_record_level text,
  override_volume_level text,
  override_locked  boolean NOT NULL DEFAULT false,     -- 코치가 고정하면 자동 재분류 금지
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- 3. 훈련 프로그램 라이브러리 (공통 템플릿)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_workout_templates (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  purpose         text,
  workout_type    text NOT NULL,
  interval_kind   text,
  body            jsonb NOT NULL,   -- warmup, main, zone, hrPctRange, rpe, cooldown, coachComment, ...
  applicable_levels  text[] NOT NULL DEFAULT '{}',
  applicable_goals   text[] NOT NULL DEFAULT '{}',
  applicable_phases  text[] NOT NULL DEFAULT '{}',
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ac_weekly_templates (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  days        jsonb NOT NULL,       -- [{day, templateId, altTemplateId}]
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- 4. 회원별 주간 스케줄 (기본 draft, 코치 승인 후 approved)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_member_schedules (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id   uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  week_start  date NOT NULL,
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  days        jsonb NOT NULL,
  warnings    text[] NOT NULL DEFAULT '{}',
  approved_by uuid,
  approved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, week_start)
);

-- ─────────────────────────────────────────────────────────────
-- 5. 훈련 수행 기록
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_training_logs (
  id              text PRIMARY KEY,
  member_id       uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  log_date        date NOT NULL,
  planned_type    text,
  completed       boolean NOT NULL DEFAULT false,
  rpe             smallint CHECK (rpe BETWEEN 0 AND 10),
  distance_km     numeric,            -- 입력 안 된 값은 NULL (0 으로 저장하지 않음)
  duration_min    numeric,
  avg_pace_sec_per_km numeric,
  avg_hr          integer,
  fatigue         smallint CHECK (fatigue BETWEEN 0 AND 10),
  soreness        smallint CHECK (soreness BETWEEN 0 AND 10),
  pain            boolean,
  sleep_hours     numeric,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ac_training_logs_member_date_idx
  ON public.ac_training_logs (member_id, log_date DESC);

-- ─────────────────────────────────────────────────────────────
-- 6. 컨디션 기반 조정 제안 (코치 승인/거절)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_adjustment_proposals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id   uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  status      text NOT NULL,   -- maintain / reduce_volume / reduce_intensity / recovery / rest / coach_review
  reasons     text[] NOT NULL DEFAULT '{}',
  signals     jsonb NOT NULL DEFAULT '[]'::jsonb,
  decision    text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected')),
  decided_by  uuid,
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- 7. 대회 준비 프로젝트
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_race_projects (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id     uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  race_name     text,
  race_date     date NOT NULL,
  event         text NOT NULL,
  goal_time_sec integer,
  plan_weeks    smallint NOT NULL,
  plan          jsonb NOT NULL,   -- phases / weeks / feasibility
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- 8. 메시지 발송 큐 (실제 발송 연동 시 사용. 현재 앱은 Mock 전용)
--    idempotency_key UNIQUE → 같은 메시지 중복 방지
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ac_message_outbox (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             text NOT NULL,
  member_id        uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  scheduled_at     timestamptz NOT NULL,
  idempotency_key  text NOT NULL UNIQUE,
  title            text NOT NULL,
  body             text NOT NULL,
  buttons          text[] NOT NULL DEFAULT '{}',
  variables        jsonb NOT NULL DEFAULT '{}'::jsonb,
  status           text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'scheduled', 'sent_mock', 'sent', 'retry_pending', 'failed', 'blocked')),
  attempts         smallint NOT NULL DEFAULT 0,
  max_attempts     smallint NOT NULL DEFAULT 3,
  last_error       text,
  next_retry_at    timestamptz,
  approved_by_coach boolean NOT NULL DEFAULT false,
  provider_message_id text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ac_message_outbox_due_idx
  ON public.ac_message_outbox (status, scheduled_at);

-- ─────────────────────────────────────────────────────────────
-- RLS — 관리자 전용
-- ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ac_settings',
    'ac_member_profiles',
    'ac_workout_templates',
    'ac_weekly_templates',
    'ac_member_schedules',
    'ac_training_logs',
    'ac_adjustment_proposals',
    'ac_race_projects',
    'ac_message_outbox'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
      t || '_admin_all', t
    );
  END LOOP;
END $$;

