-- =====================================================================
-- 레슨 종료 후 자동 복습 · 자율 훈련 안내 시스템 (ONE STEP COACH)
--
-- 적용 방법: Supabase Dashboard > SQL Editor 에 붙여넣고 Run
--   * 새 테이블(lesson_*)만 만든다. 기존 테이블/데이터는 변경하지 않는다.
--   * 여러 번 실행해도 안전하다 (IF NOT EXISTS / ON CONFLICT DO NOTHING).
--   * 아직 운영 DB 에 적용하지 않은 상태의 마이그레이션 파일이다.
--
-- 선행 조건(이미 앱에서 사용 중):
--   public.members, public.lessons, public.instructors, public.profiles
--   public.current_member_id()  ← supabase/fix-member-self-read-rls.sql
--     (없으면 회원 본인 열람 정책만 건너뛰고 NOTICE 를 남긴다)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 훈련 유형 / 핵심 지도 내용 (콘텐츠 사전 등록)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_training_types (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT '',
  effects TEXT[] NOT NULL DEFAULT '{}',
  solo_cautions TEXT[] NOT NULL DEFAULT '{}',
  default_intensity TEXT NOT NULL DEFAULT 'medium'
    CHECK (default_intensity IN ('low', 'medium', 'high')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_focus_points (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  review_point TEXT NOT NULL DEFAULT '',
  solo_tip TEXT NOT NULL DEFAULT '',
  drill_label TEXT NOT NULL DEFAULT '',
  drill_detail TEXT NOT NULL DEFAULT '',
  drill_minutes INTEGER NOT NULL DEFAULT 5,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 2. 설정 (자동 발송 ON/OFF) · 회원 수준 수동 지정
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_review_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  auto_send_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.lesson_review_settings (id, auto_send_enabled)
VALUES ('default', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.lesson_member_levels (
  member_id UUID PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 5),
  note TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. 레슨 종료 기록 (같은 날짜·시간·강사 = 한 수업)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id TEXT NOT NULL DEFAULT 'default',
  group_key TEXT NOT NULL,
  lesson_date DATE NOT NULL,
  start_time TIME,
  instructor_id UUID REFERENCES public.instructors(id) ON DELETE SET NULL,
  training_type TEXT NOT NULL REFERENCES public.lesson_training_types(key),
  intensity TEXT NOT NULL CHECK (intensity IN ('low', 'medium', 'high')),
  focus_points TEXT[] NOT NULL DEFAULT '{}',
  actual_content TEXT NOT NULL DEFAULT '',
  coach_comment TEXT NOT NULL DEFAULT '',
  self_training_override TEXT NOT NULL DEFAULT '',
  closed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lesson_reviews_unique_group UNIQUE (center_id, group_key)
);

CREATE INDEX IF NOT EXISTS idx_lesson_reviews_date
  ON public.lesson_reviews (lesson_date DESC);

-- ---------------------------------------------------------------------
-- 4. 회원별 레슨 리포트 (+ 알림톡 상태, 체크리스트, 컨디션)
--    UNIQUE(member_id, lesson_occurrence_key) = 같은 레슨 중복 발송 방지의 기준
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_review_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.lesson_reviews(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  lesson_occurrence_key TEXT NOT NULL,
  lesson_date DATE NOT NULL,
  level SMALLINT CHECK (level IS NULL OR level BETWEEN 1 AND 5),
  next_lesson_date DATE,
  report JSONB NOT NULL,

  -- 회원 활동
  checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_at TIMESTAMPTZ,
  viewed_at TIMESTAMPTZ,
  view_count INTEGER NOT NULL DEFAULT 0,
  condition TEXT CHECK (condition IS NULL OR condition IN ('good', 'normal', 'tired', 'pain')),
  condition_note TEXT NOT NULL DEFAULT '',
  condition_at TIMESTAMPTZ,

  -- 알림톡 발송 상태 (상세 기록은 lesson_review_notifications)
  notify_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (notify_status IN ('pending', 'sending', 'sent', 'mock_sent', 'failed', 'skipped')),
  notify_attempts INTEGER NOT NULL DEFAULT 0,
  notify_mode TEXT CHECK (notify_mode IS NULL OR notify_mode IN ('mock', 'live')),
  notify_claimed_at TIMESTAMPTZ,
  notify_sent_at TIMESTAMPTZ,
  notify_last_error TEXT,
  notify_idempotency_key TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT lesson_review_members_unique_occurrence UNIQUE (member_id, lesson_occurrence_key),
  CONSTRAINT lesson_review_members_unique_review UNIQUE (review_id, member_id),
  CONSTRAINT lesson_review_members_unique_idempotency UNIQUE (notify_idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_lesson_review_members_member
  ON public.lesson_review_members (member_id, lesson_date DESC);
CREATE INDEX IF NOT EXISTS idx_lesson_review_members_review
  ON public.lesson_review_members (review_id);
CREATE INDEX IF NOT EXISTS idx_lesson_review_members_notify
  ON public.lesson_review_members (notify_status);

-- ---------------------------------------------------------------------
-- 5. 알림톡 발송 시도 로그 (성공/실패 기록, 시도마다 1행)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_review_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_member_id UUID NOT NULL REFERENCES public.lesson_review_members(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('mock', 'live')),
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  template_id TEXT,
  solapi_group_id TEXT,
  error_message TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lesson_review_notifications_member
  ON public.lesson_review_notifications (review_member_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 6. RLS
--    - 관리자/강사(승인된 admin·coach): 전체
--    - 회원: 본인 리포트(lesson_review_members) 읽기만. 쓰기는 서버 액션(서비스 롤) 전용
--    - 콘텐츠 사전/설정은 로그인 사용자 읽기, 관리자만 쓰기
-- ---------------------------------------------------------------------
ALTER TABLE public.lesson_training_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_focus_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_review_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_member_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_review_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_review_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_training_types_read ON public.lesson_training_types;
CREATE POLICY lesson_training_types_read ON public.lesson_training_types
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS lesson_training_types_admin_write ON public.lesson_training_types;
CREATE POLICY lesson_training_types_admin_write ON public.lesson_training_types
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_focus_points_read ON public.lesson_focus_points;
CREATE POLICY lesson_focus_points_read ON public.lesson_focus_points
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS lesson_focus_points_admin_write ON public.lesson_focus_points;
CREATE POLICY lesson_focus_points_admin_write ON public.lesson_focus_points
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_review_settings_staff_read ON public.lesson_review_settings;
CREATE POLICY lesson_review_settings_staff_read ON public.lesson_review_settings
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'));
DROP POLICY IF EXISTS lesson_review_settings_admin_write ON public.lesson_review_settings;
CREATE POLICY lesson_review_settings_admin_write ON public.lesson_review_settings
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_member_levels_staff_all ON public.lesson_member_levels;
CREATE POLICY lesson_member_levels_staff_all ON public.lesson_member_levels
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_reviews_staff_all ON public.lesson_reviews;
CREATE POLICY lesson_reviews_staff_all ON public.lesson_reviews
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_review_members_staff_all ON public.lesson_review_members;
CREATE POLICY lesson_review_members_staff_all ON public.lesson_review_members
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS lesson_review_notifications_staff_all ON public.lesson_review_notifications;
CREATE POLICY lesson_review_notifications_staff_all ON public.lesson_review_notifications
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'coach') AND p.approval_status = 'approved'));

-- 회원 본인 리포트 읽기 (current_member_id() 가 있을 때만)
DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS lesson_review_members_self_read ON public.lesson_review_members';
    EXECUTE 'CREATE POLICY lesson_review_members_self_read ON public.lesson_review_members
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id())';
  ELSE
    RAISE NOTICE 'public.current_member_id() 가 없어 회원 본인 열람 정책을 건너뜁니다. supabase/fix-member-self-read-rls.sql 을 먼저 실행하세요.';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 7. 기본 콘텐츠 시드 (이미 있으면 건드리지 않음 — 관리자가 고친 내용 보존)
-- ---------------------------------------------------------------------
-- >>> SEED BEGIN (scripts/generate-lesson-review-seed.ts 가 생성)
INSERT INTO public.lesson_training_types
  (key, label, description, purpose, effects, solo_cautions, default_intensity, sort_order)
VALUES
  ('easy_run', 'Easy Run', '대화가 가능한 편안한 속도로 달리는 가장 기본적인 러닝입니다.', '무리 없이 달리는 시간을 늘려 기초 체력(유산소 기반)을 만듭니다.', ARRAY['심폐 기능 향상', '부상 위험을 낮추며 달리는 거리 늘리기', '다음 고강도 훈련을 위한 회복']::TEXT[], ARRAY['옆 사람과 말할 수 있는 속도를 유지하세요.', '숨이 차오르면 걷거나 속도를 더 낮추세요.', '기록(시계)보다 몸의 느낌을 기준으로 달리세요.']::TEXT[], 'low', 1),
  ('threshold_run', 'Threshold Run', '"편하지는 않지만 유지할 수 있는" 속도로 일정 시간 이어 달리는 훈련입니다.', '젖산 역치를 끌어올려 빠른 속도를 더 오래 유지하는 능력을 키웁니다.', ARRAY['지속 가능한 페이스 향상', '대회 중반 이후 버티는 힘 강화', '러닝 효율 개선']::TEXT[], ARRAY['혼자서 같은 강도를 반복하지 말고 오늘 수업이 끝난 뒤에는 쉬어 주세요.', '호흡이 무너지면 속도를 낮추고 훈련을 중단하세요.', '충분한 준비운동 없이 강도를 올리지 마세요.']::TEXT[], 'high', 2),
  ('interval_run', 'Interval Run', '빠르게 달리기와 쉬기를 번갈아 반복하는 훈련입니다.', '빠른 속도에 몸을 적응시키고 최대 산소 섭취 능력과 스피드를 높입니다.', ARRAY['스피드·심폐 능력 향상', '레이스 후반 스퍼트 능력 강화', '러닝 경제성 향상']::TEXT[], ARRAY['고강도 훈련 직후 혼자서 인터벌을 추가하지 마세요.', '쉬는 구간을 줄이지 말고 정해진 만큼 충분히 쉬세요.', '통증이 있으면 즉시 중단하고 지도자와 상담하세요.']::TEXT[], 'high', 3),
  ('tempo_run', 'Tempo Run', '약간 힘들다고 느끼는 속도로 일정 거리를 꾸준히 달리는 훈련입니다.', '목표 페이스를 몸에 익히고 페이스 유지 능력을 키웁니다.', ARRAY['페이스 감각 향상', '지구력 향상', '대회 목표 속도 적응']::TEXT[], ARRAY['처음부터 너무 빠르게 출발하지 마세요.', '후반에 무너지지 않을 속도로 시작하세요.', '훈련 후 충분히 걷고 스트레칭하세요.']::TEXT[], 'high', 4),
  ('lsd', 'LSD', 'Long Slow Distance. 천천히 오래 달리는 훈련입니다.', '오래 달릴 수 있는 지구력과 지방 연소 능력을 키웁니다.', ARRAY['지구력 향상', '장거리 대비 근지구력 강화', '정신적 인내력 향상']::TEXT[], ARRAY['속도보다 시간을 기준으로 천천히 달리세요.', '물과 에너지 보충을 챙기세요.', '다리 근육에 통증이 오면 거리를 줄이세요.']::TEXT[], 'medium', 5),
  ('buildup_run', 'Build-up Run', '천천히 시작해서 점점 속도를 올려 가는 러닝입니다.', '속도를 단계적으로 올리는 감각과 후반 페이스 조절 능력을 기릅니다.', ARRAY['페이스 조절 능력 향상', '후반 가속 능력', '부상 위험이 낮은 스피드 훈련']::TEXT[], ARRAY['초반 속도를 반드시 편하게 시작하세요.', '마지막 구간도 "전력"이 아니라 "조금 힘든 정도"까지만 올리세요.', '속도를 올릴 때 자세가 무너지지 않는지 확인하세요.']::TEXT[], 'medium', 6),
  ('recovery_run', 'Recovery Run', '피로를 풀기 위해 아주 가볍게 달리는 회복 러닝입니다.', '근육 피로를 줄이고 혈액 순환을 도와 회복을 앞당깁니다.', ARRAY['피로 회복', '근육 뭉침 완화', '꾸준한 러닝 습관 유지']::TEXT[], ARRAY['"너무 느리다" 싶을 정도로 천천히 달리세요.', '피로가 심하면 달리지 말고 걷기로 대체하세요.', '거리나 시간을 늘리지 마세요.']::TEXT[], 'low', 7),
  ('running_drills', 'Running Drills', '러닝 동작을 부분별로 나누어 연습하는 기술 훈련입니다.', '효율적인 러닝 자세와 신경-근육 협응력을 키웁니다.', ARRAY['러닝 자세 개선', '착지·팔치기·케이던스 감각 향상', '부상 예방']::TEXT[], ARRAY['평평하고 미끄럽지 않은 곳에서 하세요.', '천천히 정확하게, 횟수보다 동작의 질을 우선하세요.', '피곤한 상태에서는 쉬운 동작만 하세요.']::TEXT[], 'low', 8),
  ('strength_training', 'Strength Training', '달리기에 필요한 근력을 키우는 보강 운동입니다.', '코어와 하체 근력을 키워 러닝 안정성과 부상 방지 능력을 높입니다.', ARRAY['자세 유지력 향상', '추진력 향상', '부상 위험 감소']::TEXT[], ARRAY['무게나 횟수를 갑자기 늘리지 마세요.', '동작은 반동 없이 천천히, 정확한 자세로 하세요.', '근육통이 심한 날은 같은 부위를 쉬어 주세요.']::TEXT[], 'medium', 9),
  ('other', '기타 훈련', '오늘 수업에서 진행한 별도의 훈련입니다. 지도자가 적은 내용을 확인하세요.', '오늘 수업의 목표에 맞춘 맞춤 훈련입니다.', ARRAY['지도자가 안내한 목표에 맞춘 훈련 효과']::TEXT[], ARRAY['오늘 배운 내용을 천천히 정확하게 복습하세요.', '몸 상태가 좋지 않으면 무리하지 마세요.']::TEXT[], 'medium', 10)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.lesson_focus_points
  (key, label, review_point, solo_tip, drill_label, drill_detail, drill_minutes, sort_order)
VALUES
  ('form', '러닝 자세', '머리-어깨-골반-발이 일직선이 되도록 몸을 살짝 앞으로 기울이며 달리는 자세를 연습했습니다.', '거울이나 영상으로 옆모습을 한 번 확인해 보세요. 어깨에 힘이 들어가지 않게 하세요.', '벽 기대어 자세 만들기', '벽에 기대어 몸을 일직선으로 만들고 15초씩 3회 유지하세요.', 5, 1),
  ('arm_swing', '팔치기', '팔꿈치를 약 90도로 굽혀 앞뒤로 가볍게 흔드는 팔치기를 연습했습니다.', '팔이 몸 중심을 가로지르지 않게 하고, 주먹은 달걀을 쥔 듯 가볍게 쥐세요.', '제자리 팔치기', '제자리에서 20초씩 6세트, 팔꿈치가 뒤로 쭉 빠지는 느낌에 집중하세요.', 5, 2),
  ('landing', '착지', '발이 몸 바로 아래에 가볍게 닿도록 착지하는 연습을 했습니다.', '발을 앞으로 내밀어 쿵쿵 찍지 마세요. "소리 없이" 착지하는 느낌을 기억하세요.', '제자리 가벼운 뛰기', '제자리에서 30초씩 4세트 가볍게 뛰며 착지 소리를 줄여 보세요.', 5, 3),
  ('cadence', '케이던스', '1분당 발걸음 수를 의식하며 가볍고 짧은 보폭으로 달리는 연습을 했습니다.', '보폭을 억지로 늘리지 말고 발걸음 수를 조금만 높여 보세요. 메트로놈 앱을 활용해도 좋습니다.', '리듬 걷기·달리기', '메트로놈(분당 165~175회)에 맞춰 1분 걷기 → 1분 가볍게 달리기를 4회 반복하세요.', 8, 4),
  ('breathing', '호흡', '리듬에 맞춰 코와 입으로 안정적으로 호흡하는 방법을 연습했습니다.', '호흡이 거칠어지면 속도를 낮추세요. 보통 2걸음 들이쉬고 2걸음 내쉬는 리듬이 기본입니다.', '리듬 호흡 걷기', '3걸음 들이쉬고 3걸음 내쉬는 호흡으로 5분 걸으며 리듬을 익히세요.', 5, 5),
  ('pace_control', '페이스 조절', '출발부터 끝까지 일정한 속도를 유지하는 페이스 감각을 연습했습니다.', '처음 1km는 일부러 느리게 시작하고, 시계보다 호흡과 느낌을 먼저 확인하세요.', '일정 페이스 조깅', '편한 속도로 10분 달리며 1분마다 느낌(호흡)을 점검하세요.', 12, 6),
  ('pelvic_stability', '골반 안정성', '달리는 동안 골반이 좌우로 흔들리지 않도록 코어와 둔근을 쓰는 연습을 했습니다.', '한 발로 설 때 골반이 내려가지 않는지 확인하세요. 통증이 있으면 동작을 줄이세요.', '브릿지 + 한 발 서기', '브릿지 12회 2세트, 한 발로 서서 20초씩 좌우 2회 유지하세요.', 8, 7),
  ('ground_reaction', '지면 반발력', '지면을 짧고 탄력 있게 밀어내며 반발력을 활용하는 연습을 했습니다.', '점프하듯 높게 뛰지 말고 "지면을 가볍게 튕기는" 느낌을 기억하세요. 피로 시에는 하지 마세요.', '제자리 발목 튕기기', '제자리에서 발목만 사용해 가볍게 튕기는 동작을 20회 3세트 하세요.', 5, 8),
  ('cardio_endurance', '심폐지구력', '심박수를 안정적으로 유지하며 오래 달리는 심폐지구력 훈련을 했습니다.', '대화가 가능한 속도를 지키세요. 숨이 차면 걷기로 전환해도 괜찮습니다.', '걷기-조깅 반복', '2분 걷기 + 2분 조깅을 4회 반복하세요. 숨이 편한 속도가 기준입니다.', 16, 9),
  ('muscular_endurance', '근지구력', '하체와 코어가 오래 버틸 수 있도록 근지구력을 키우는 운동을 했습니다.', '횟수를 채우는 것보다 마지막 반복까지 자세를 지키는 것이 중요합니다.', '맨몸 하체 서킷', '스쿼트 12회 · 런지 좌우 8회 · 플랭크 30초를 2세트 하세요.', 10, 10)
ON CONFLICT (key) DO NOTHING;
-- <<< SEED END

NOTIFY pgrst, 'reload schema';
