-- 공개 수강·체험 신청
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.public_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_type TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  birth_year_or_age TEXT,
  gender TEXT,
  running_experience TEXT,
  recent_record TEXT,
  injury_history TEXT,
  preferred_time TEXT,
  agreed_privacy BOOLEAN NOT NULL DEFAULT false,
  agreed_waiver BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'new',
  admin_memo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT public_applications_program_check CHECK (
    program_type IN ('marathon_full', 'trial_lesson', 'adult_running', 'youth_athlete')
  ),
  CONSTRAINT public_applications_status_check CHECK (
    status IN ('new', 'contacted', 'paid', 'enrolled', 'cancelled')
  ),
  CONSTRAINT public_applications_consent_check CHECK (
    agreed_privacy = true AND agreed_waiver = true
  )
);

CREATE INDEX IF NOT EXISTS public_applications_status_created_idx
  ON public.public_applications (status, created_at DESC);

CREATE INDEX IF NOT EXISTS public_applications_created_idx
  ON public.public_applications (created_at DESC);

ALTER TABLE public.public_applications ENABLE ROW LEVEL SECURITY;

GRANT INSERT ON TABLE public.public_applications TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.public_applications TO authenticated;

DROP POLICY IF EXISTS public_applications_insert_public ON public.public_applications;
DROP POLICY IF EXISTS public_applications_admin_select ON public.public_applications;
DROP POLICY IF EXISTS public_applications_admin_update ON public.public_applications;
DROP POLICY IF EXISTS public_applications_admin_delete ON public.public_applications;

CREATE POLICY public_applications_insert_public
  ON public.public_applications
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    agreed_privacy = true
    AND agreed_waiver = true
    AND status = 'new'
    AND admin_memo IS NULL
    AND char_length(trim(name)) BETWEEN 1 AND 40
    AND char_length(trim(phone)) BETWEEN 8 AND 20
    AND program_type IN ('marathon_full', 'trial_lesson', 'adult_running', 'youth_athlete')
  );

CREATE POLICY public_applications_admin_select
  ON public.public_applications
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY public_applications_admin_update
  ON public.public_applications
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY public_applications_admin_delete
  ON public.public_applications
  FOR DELETE
  TO authenticated
  USING (public.is_admin());
