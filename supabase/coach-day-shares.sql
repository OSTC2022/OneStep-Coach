-- 강사 일일 수업 공유 링크 (복수 날짜)
-- Supabase SQL Editor에서 실행

CREATE TABLE IF NOT EXISTS public.coach_day_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  instructor_id UUID NOT NULL REFERENCES public.instructors(id) ON DELETE CASCADE,
  share_date DATE NOT NULL,
  share_dates DATE[] NOT NULL DEFAULT '{}',
  created_by UUID NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS coach_day_shares_token_idx
  ON public.coach_day_shares (token);

CREATE INDEX IF NOT EXISTS coach_day_shares_created_by_idx
  ON public.coach_day_shares (created_by, created_at DESC);

CREATE INDEX IF NOT EXISTS coach_day_shares_instructor_date_idx
  ON public.coach_day_shares (instructor_id, share_date);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.coach_day_shares TO authenticated;

ALTER TABLE public.coach_day_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated full access coach_day_shares" ON public.coach_day_shares;
CREATE POLICY "Authenticated full access coach_day_shares"
  ON public.coach_day_shares FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
