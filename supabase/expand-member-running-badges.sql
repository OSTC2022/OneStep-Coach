-- 원스텝 러닝 뱃지 16종으로 확장
-- 기존 8종 CHECK 제약을 교체합니다. 재실행 안전.
-- 운영 DB에는 요청이 있을 때만 적용하세요.

ALTER TABLE public.member_badges
  DROP CONSTRAINT IF EXISTS member_badges_code_check;

ALTER TABLE public.member_badges
  ADD CONSTRAINT member_badges_code_check CHECK (
    badge_code IN (
      'FIRST_RUN',
      'MONTHLY_50K',
      'MONTHLY_100K',
      'MONTHLY_200K',
      'MONTHLY_300K',
      'PB_BREAKER',
      'STREAK_WEEK',
      'BATTLE_MVP',
      'GARMIN_SYNC',
      'HALF_FINISHER',
      'FULL_MARATHONER',
      'EARLY_BIRD',
      'NIGHT_RUNNER',
      'STREAK_7DAY',
      'IRON_ATTENDANCE',
      'LIFETIME_500K'
    )
  );

NOTIFY pgrst, 'reload schema';
