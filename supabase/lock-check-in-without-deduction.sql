-- 출석 RPC는 수업권을 차감하지 않는다. 차감은 앱의 서명 완료 경로에서만 한다.
-- Supabase SQL Editor에서 실행하세요. 앱 배포만으로는 기존 DB 함수가 바뀌지 않습니다.

CREATE OR REPLACE FUNCTION public.check_in_lesson(
  p_lesson_id UUID,
  p_status TEXT DEFAULT 'present',
  p_signature_data TEXT DEFAULT NULL,
  p_signature_url TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_lesson RECORD;
  v_session_id UUID;
  v_member_remaining INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', '로그인이 필요합니다.');
  END IF;

  IF NOT (public.is_admin() OR public.is_coach()) THEN
    RETURN jsonb_build_object('error', '출석 체크 권한이 없습니다.');
  END IF;

  SELECT l.* INTO v_lesson
  FROM public.lessons l
  WHERE l.id = p_lesson_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', '수업을 찾을 수 없습니다.');
  END IF;

  IF v_lesson.member_id IS NULL THEN
    RETURN jsonb_build_object('error', '회원이 연결되지 않은 수업입니다.');
  END IF;

  SELECT id INTO v_session_id
  FROM public.lesson_sessions
  WHERE lesson_id = p_lesson_id
  LIMIT 1;

  IF v_session_id IS NULL THEN
    INSERT INTO public.lesson_sessions (
      lesson_id, member_id, instructor_id, session_package_id,
      session_date, checked_in_at, checked_in_by, status,
      notes, signature_data, signature_url
    ) VALUES (
      p_lesson_id, v_lesson.member_id, v_lesson.instructor_id, v_lesson.session_package_id,
      v_lesson.lesson_date, NOW(), v_user_id, p_status,
      p_notes, p_signature_data, p_signature_url
    )
    RETURNING id INTO v_session_id;
  ELSE
    UPDATE public.lesson_sessions SET
      status = p_status,
      checked_in_at = NOW(),
      checked_in_by = v_user_id,
      notes = COALESCE(p_notes, notes),
      signature_data = COALESCE(p_signature_data, signature_data),
      signature_url = COALESCE(p_signature_url, signature_url),
      updated_at = NOW()
    WHERE id = v_session_id;
  END IF;

  UPDATE public.lessons
  SET attendance_status = p_status
  WHERE id = p_lesson_id;

  SELECT remaining_sessions INTO v_member_remaining
  FROM public.members WHERE id = v_lesson.member_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'lesson_session_id', v_session_id,
    'member_remaining_sessions', v_member_remaining
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
