-- 가민 웹훅 logged_at +9시간 이중 적용 보정
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 실제 마일리지 테이블: running_league_mileage_logs
-- Garmin startTimeInSeconds는 UTC epoch이므로 Asia/Seoul 날짜로만 변환한다.
-- 같은 garmin:<summaryId> 행은 INSERT하지 않고 logged_at만 갱신한다.

BEGIN;

WITH garmin_dates AS (
  SELECT
    ga.summary_id,
    COALESCE(
      CASE
        WHEN (ga.raw_payload ->> 'startTimeInSeconds') ~ '^[0-9]+(\.[0-9]+)?$'
          THEN (
            to_timestamp((ga.raw_payload ->> 'startTimeInSeconds')::double precision)
            AT TIME ZONE 'Asia/Seoul'
          )::date
        ELSE NULL
      END,
      CASE
        WHEN ga.start_time_utc IS NOT NULL
          THEN (ga.start_time_utc AT TIME ZONE 'Asia/Seoul')::date
        ELSE NULL
      END
    ) AS logged_at_kst
  FROM public.garmin_activities ga
),
matched_logs AS (
  SELECT
    logs.id,
    logs.participant_id,
    logs.logged_at AS previous_logged_at,
    garmin_dates.logged_at_kst
  FROM public.running_league_mileage_logs logs
  JOIN garmin_dates
    ON garmin_dates.summary_id = COALESCE(
      NULLIF(btrim(logs.external_activity_id), ''),
      NULLIF(regexp_replace(COALESCE(logs.image_hash, ''), '^garmin:', ''), ''),
      (regexp_match(logs.notes, '^garmin:([^[:space:]·]+)'))[1]
    )
  WHERE logs.notes LIKE 'garmin:%'
    AND garmin_dates.logged_at_kst IS NOT NULL
)
UPDATE public.running_league_mileage_logs logs
SET
  logged_at = matched_logs.logged_at_kst,
  updated_at = now()
FROM matched_logs
WHERE logs.id = matched_logs.id
  AND logs.logged_at IS DISTINCT FROM matched_logs.logged_at_kst;

-- 원본 startTime이 없을 때만 확인된 행을 보정한다.
UPDATE public.running_league_mileage_logs
SET
  logged_at = DATE '2026-12-19',
  updated_at = now()
WHERE id = '8d51f18b-5c01-43ec-b680-cbee54ba4ccd'
  AND notes LIKE 'garmin:25443509725%'
  AND logged_at IS DISTINCT FROM DATE '2026-12-19'
  AND NOT EXISTS (
    SELECT 1
    FROM public.garmin_activities ga
    WHERE ga.summary_id = '25443509725'
      AND (
        (ga.raw_payload ->> 'startTimeInSeconds') ~ '^[0-9]+(\.[0-9]+)?$'
        OR ga.start_time_utc IS NOT NULL
      )
  );

UPDATE public.running_league_mileage_logs
SET
  logged_at = DATE '2026-12-19',
  updated_at = now()
WHERE id = '4a213904-da9d-4665-b061-8baaffad3fb7'
  AND notes LIKE 'garmin:25440022710%'
  AND logged_at IS DISTINCT FROM DATE '2026-12-19'
  AND NOT EXISTS (
    SELECT 1
    FROM public.garmin_activities ga
    WHERE ga.summary_id = '25440022710'
      AND (
        (ga.raw_payload ->> 'startTimeInSeconds') ~ '^[0-9]+(\.[0-9]+)?$'
        OR ga.start_time_utc IS NOT NULL
      )
  );

-- 김준무 0.85km: startTimeInSeconds 1797651213 → 2026-12-19 12:33:33 KST.
-- 오전 시작이라 기존 logged_at 2026-12-19가 맞다. 원본이 있으면 그 날짜로만 맞춘다.
UPDATE public.running_league_mileage_logs logs
SET
  logged_at = (
    to_timestamp((ga.raw_payload ->> 'startTimeInSeconds')::double precision)
    AT TIME ZONE 'Asia/Seoul'
  )::date,
  updated_at = now()
FROM public.garmin_activities ga
WHERE logs.id = '83f71cf9-1f84-4116-8346-a65c62778923'
  AND logs.notes LIKE 'garmin:25439445650%'
  AND ga.summary_id = '25439445650'
  AND (ga.raw_payload ->> 'startTimeInSeconds') ~ '^[0-9]+(\.[0-9]+)?$'
  AND logs.logged_at IS DISTINCT FROM (
    to_timestamp((ga.raw_payload ->> 'startTimeInSeconds')::double precision)
    AT TIME ZONE 'Asia/Seoul'
  )::date;

-- 보정된 참가자의 포털 기간 마일리지를 오늘(KST)까지 다시 합산한다.
WITH bounds AS (
  SELECT
    COALESCE(
      (
        SELECT adult_running_portal_ranking_cycle_start_date
        FROM public.center_settings
        LIMIT 1
      ),
      date_trunc('month', (timezone('Asia/Seoul', now()))::date)::date
    ) AS start_date,
    (timezone('Asia/Seoul', now()))::date AS end_date
),
affected AS (
  SELECT DISTINCT participant_id
  FROM public.running_league_mileage_logs
  WHERE notes LIKE 'garmin:%'
),
totals AS (
  SELECT
    logs.participant_id,
    ROUND(COALESCE(SUM(logs.distance_km), 0)::numeric, 2) AS mileage_km
  FROM public.running_league_mileage_logs logs
  CROSS JOIN bounds
  WHERE logs.participant_id IN (SELECT participant_id FROM affected)
    AND logs.logged_at >= bounds.start_date
    AND logs.logged_at <= bounds.end_date
    AND btrim(COALESCE(logs.notes, '')) <> 'offline-class-attendance'
  GROUP BY logs.participant_id
)
UPDATE public.running_league_participants participants
SET
  mileage_km = COALESCE(totals.mileage_km, 0),
  mileage_score = CASE
    WHEN COALESCE(totals.mileage_km, 0) <= 0 THEN 0
    WHEN COALESCE(totals.mileage_km, 0) >= 80 THEN 100
    WHEN COALESCE(totals.mileage_km, 0) <= 20 THEN ROUND((COALESCE(totals.mileage_km, 0) / 20.0) * 40)
    WHEN COALESCE(totals.mileage_km, 0) <= 40 THEN ROUND(40 + ((COALESCE(totals.mileage_km, 0) - 20) / 20.0) * 20)
    WHEN COALESCE(totals.mileage_km, 0) <= 60 THEN ROUND(60 + ((COALESCE(totals.mileage_km, 0) - 40) / 20.0) * 20)
    ELSE ROUND(80 + ((COALESCE(totals.mileage_km, 0) - 60) / 20.0) * 20)
  END,
  updated_at = now()
FROM affected
LEFT JOIN totals ON totals.participant_id = affected.participant_id
WHERE participants.id = affected.participant_id
  AND (
    participants.mileage_km IS DISTINCT FROM COALESCE(totals.mileage_km, 0)
    OR participants.mileage_score IS DISTINCT FROM CASE
      WHEN COALESCE(totals.mileage_km, 0) <= 0 THEN 0
      WHEN COALESCE(totals.mileage_km, 0) >= 80 THEN 100
      WHEN COALESCE(totals.mileage_km, 0) <= 20 THEN ROUND((COALESCE(totals.mileage_km, 0) / 20.0) * 40)
      WHEN COALESCE(totals.mileage_km, 0) <= 40 THEN ROUND(40 + ((COALESCE(totals.mileage_km, 0) - 20) / 20.0) * 20)
      WHEN COALESCE(totals.mileage_km, 0) <= 60 THEN ROUND(60 + ((COALESCE(totals.mileage_km, 0) - 40) / 20.0) * 20)
      ELSE ROUND(80 + ((COALESCE(totals.mileage_km, 0) - 60) / 20.0) * 20)
    END
  );

COMMIT;

-- 확인
SELECT
  id,
  distance_km,
  logged_at,
  notes
FROM public.running_league_mileage_logs
WHERE id IN (
  '8d51f18b-5c01-43ec-b680-cbee54ba4ccd',
  '4a213904-da9d-4665-b061-8baaffad3fb7',
  '83f71cf9-1f84-4116-8346-a65c62778923'
)
ORDER BY notes;
