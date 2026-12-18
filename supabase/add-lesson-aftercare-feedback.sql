-- 레슨 애프터케어 카톡 문구 작성·복사 이력
-- admin / coach(instructor) 공유

CREATE TABLE IF NOT EXISTS public.lesson_aftercare_feedback_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  member_name TEXT NOT NULL,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  lesson_date DATE,
  sport_label TEXT,
  tone TEXT NOT NULL CHECK (tone IN ('adult', 'youth')),
  message TEXT NOT NULL,
  selections JSONB NOT NULL DEFAULT '{}'::jsonb,
  copied_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS lesson_aftercare_feedback_member_idx
  ON public.lesson_aftercare_feedback_logs (member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS lesson_aftercare_feedback_created_idx
  ON public.lesson_aftercare_feedback_logs (created_at DESC);

ALTER TABLE public.lesson_aftercare_feedback_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_aftercare_feedback_staff_all ON public.lesson_aftercare_feedback_logs;
CREATE POLICY lesson_aftercare_feedback_staff_all ON public.lesson_aftercare_feedback_logs
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_coach())
  WITH CHECK (public.is_admin() OR public.is_coach());

COMMENT ON TABLE public.lesson_aftercare_feedback_logs IS '레슨 후 카톡 피드백 문구 복사·작성 이력';

NOTIFY pgrst, 'reload schema';
