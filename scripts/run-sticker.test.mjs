/**
 * lib/run-sticker.ts 단위 테스트 (Canvas 없이 순수 데이터 매핑만 검증)
 *   실행: node --test scripts/run-sticker.test.mjs   (OneStep-Coach 폴더에서)
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  STICKER_ACCENTS,
  STICKER_BRAND,
  STICKER_DEFAULT_ACCENT,
  STICKER_EMBLEM_CENTER_Y_RATIO,
  STICKER_EMBLEM_SRC,
  STICKER_EMBLEM_WIDTH_RATIO,
  STICKER_HEIGHT,
  STICKER_HR_ZONES,
  STICKER_MAP_DARK_FILTER,
  STICKER_MAP_ROUTE_BOX,
  STICKER_MAP_TILE_PX,
  STICKER_NO_ROUTE_SUB,
  STICKER_NO_ROUTE_TITLE,
  STICKER_NO_SPLIT_MESSAGE,
  STICKER_NO_SPLIT_SUB,
  STICKER_NO_SPLIT_TITLE,
  STICKER_PNG_NO_HR_TITLE,
  STICKER_PNG_NO_ROUTE_SUB,
  STICKER_PNG_NO_ROUTE_TITLE,
  STICKER_PNG_NO_SPLIT_SUB,
  STICKER_PNG_NO_SPLIT_TITLE,
  STICKER_MAP_ATTRIBUTION,
  STICKER_SPLIT_AREA_BOTTOM,
  STICKER_SPLIT_AREA_BOTTOM_OVERFLOW,
  STICKER_SPLIT_AREA_TOP,
  STICKER_SPLIT_CENTER_Y,
  STICKER_SPLIT_MAX_ROWS,
  STICKER_SPLIT_MAX_ROW_STEP,
  STICKER_TEMPLATES,
  STICKER_TEXT_THEMES,
  STICKER_WIDTH,
  buildStickerRecord,
  buildStickerViewModel,
  computeSplitLayout,
  computeStickerMapView,
  computeStickerZone,
  extractKmSplits,
  extractLapSplits,
  extractRoutePointsFromRaw,
  extractStickerLapsFromRaw,
  extractStickerMetricsFromRaw,
  formatStickerClock,
  formatStickerDateDot,
  formatStickerDateUpper,
  formatStickerDurationCompact,
  formatStickerKm,
  formatStickerMonthDayUpper,
  formatStickerPassNo,
  formatStickerPace,
  formatStickerPaceColon,
  formatStickerShortDate,
  formatStickerWeekday,
  formatStickerWeekdayFullEn,
  lngLatToWorldPixel,
  projectStickerRoute,
  stickerAccentById,
  stickerActivityLabel,
  stickerActivityLabelEn,
  stickerExtraMetricParts,
  stickerExtraMetricsLine,
  stickerFileName,
  stickerGridCells,
  stickerMapStatParts,
  stickerMapTileUrl,
  stickerStatRows,
  stickerTagCloudRows,
  stickerTemplateNotice,
  stickerThemeById,
} from "../lib/run-sticker.ts";

const REAL_LAPS = [
  { index: 1, distanceKm: 1, durationSeconds: 316, paceSecPerKm: 315.97 },
  { index: 2, distanceKm: 1, durationSeconds: 306, paceSecPerKm: 305.92 },
  { index: 3, distanceKm: 1, durationSeconds: 302, paceSecPerKm: 302.08 },
  { index: 4, distanceKm: 1, durationSeconds: 290, paceSecPerKm: 289.98 },
  { index: 5, distanceKm: 1, durationSeconds: 259, paceSecPerKm: 259.05 },
  { index: 6, distanceKm: 1, durationSeconds: 254, paceSecPerKm: 253.64 },
  { index: 7, distanceKm: 1, durationSeconds: 257, paceSecPerKm: 256.7 },
  { index: 8, distanceKm: 1, durationSeconds: 259, paceSecPerKm: 258.68 },
  { index: 9, distanceKm: 1, durationSeconds: 257, paceSecPerKm: 257.03 },
  { index: 10, distanceKm: 1, durationSeconds: 260, paceSecPerKm: 259.5 },
  { index: 11, distanceKm: 1, durationSeconds: 262, paceSecPerKm: 261.73 },
  { index: 12, distanceKm: 1, durationSeconds: 261, paceSecPerKm: 261.1 },
  { index: 13, distanceKm: 1, durationSeconds: 261, paceSecPerKm: 260.8 },
  { index: 14, distanceKm: 0.225, durationSeconds: 58, paceSecPerKm: 259.65 },
];

/** 2026-12-22 13.22km 기록의 실제 raw_payload.laps 모양 (camelCase 정규화 객체) */
const RAW_WITH_LAPS = {
  activityType: "TREADMILL_RUNNING",
  lapsSource: "garmin_personal_api_fit",
  laps: [
    { lapIndex: 1, distanceKm: 1, durationSeconds: 315.971, paceSecPerKm: 315.97, averageHR: 99, maxHR: 108, totalCalories: 35, trigger: "distance" },
    { lapIndex: 2, distanceKm: 1, durationSeconds: 305.919, paceSecPerKm: 305.92, averageHR: 106, maxHR: 110, totalCalories: 37, trigger: "distance" },
    { lapIndex: 3, distanceKm: 1, durationSeconds: 302.08, paceSecPerKm: 302.08, averageHR: 110, maxHR: 116, totalCalories: 36, trigger: "distance" },
    { lapIndex: 14, distanceKm: 0.225, durationSeconds: 58, paceSecPerKm: 259.65, averageHR: 128, maxHR: 149, totalCalories: 7, trigger: "session_end" },
  ],
};

test("템플릿 11종이 오리지널 순서 그대로이고 브랜드는 ONESTEP (타사 로고·상표 없음)", () => {
  assert.deepEqual(
    STICKER_TEMPLATES.map((t) => t.id),
    [
      "fullStack",
      "leftStats",
      "pillCloud",
      "classic3",
      "racePass",
      "leftGrid",
      "heroEmblem",
      "kmSplits",
      "lapSplits",
      "route",
      "mapPoster",
    ],
  );
  assert.equal(STICKER_TEMPLATES.length, 11);
  assert.deepEqual(
    STICKER_TEMPLATES.slice(0, 7).map((t) => t.name),
    [
      "Full Vertical Stack",
      "Left 3-Stat Row",
      "Outline Pill Cloud",
      "Classic 3-Stat + Emblem",
      "Race Pass Ticket",
      "Left 3×2 Grid",
      "Hero Big Emblem",
    ],
  );
  assert.equal(STICKER_TEMPLATES[2].sub, "좌측 정렬 태그 클라우드 — 엠블럼 · 날짜 · 기록");
  assert.equal(STICKER_TEMPLATES[4].sub, "좌우 펀칭 레이스 패스 — 엠블럼·날짜·거리");
  const route = STICKER_TEMPLATES[9];
  assert.equal(route.name, "GPS 코스 라인");
  assert.equal(route.sub, "지도 없이 뛴 코스 선만 투명하게");
  const map = STICKER_TEMPLATES[10];
  assert.equal(map.name, "지도 + 기록 포스터");
  assert.equal(STICKER_BRAND, "ONESTEP");
  assert.equal(STICKER_WIDTH, 1080);
  assert.equal(STICKER_HEIGHT, 1920);
  // 원스텝 엠블럼(펄스 서클) — 투명 PNG 1024×1024 안 그림 비율 661/1024 ≈ 0.6455
  assert.equal(STICKER_EMBLEM_SRC, "/brand-pulse-icon.png");
  assert.ok(STICKER_EMBLEM_WIDTH_RATIO > 0.6 && STICKER_EMBLEM_WIDTH_RATIO < 0.7);
  assert.ok(STICKER_EMBLEM_CENTER_Y_RATIO > 0.45 && STICKER_EMBLEM_CENTER_Y_RATIO < 0.52);
  const all = JSON.stringify([...STICKER_TEMPLATES, ...STICKER_TEXT_THEMES, ...STICKER_ACCENTS]).toLowerCase();
  assert.ok(!all.includes("strava"), "타사 상표 문자열 금지");
  assert.ok(!all.includes("crewone"), "타 브랜드 이름 금지");
});

test("스타일 토글 — 텍스트 화이트/블랙 · 포인트 라임(기본)/블루/오렌지", () => {
  assert.deepEqual(STICKER_TEXT_THEMES.map((t) => t.id), ["white", "black"]);
  assert.deepEqual(STICKER_ACCENTS.map((a) => a.id), ["lime", "blue", "orange"]);
  assert.equal(STICKER_DEFAULT_ACCENT, "lime");
  assert.equal(STICKER_ACCENTS[0].id, STICKER_DEFAULT_ACCENT);
  assert.equal(STICKER_ACCENTS[0].color, "#A3E635");
  assert.equal(STICKER_ACCENTS[1].color, "#2563EB");
  assert.equal(STICKER_ACCENTS[2].color, "#F95D1F");
  assert.equal(stickerThemeById("white").color, "#FFFFFF");
  assert.equal(stickerThemeById("black").color, "#0A0F14");
  assert.equal(stickerAccentById("lime").onColor, "#0A0F14");
  assert.equal(stickerAccentById("nope").id, "lime");
});

test("포맷 — 페이스 · 시간 · 거리 · 날짜(영문 요일) · 파일명 onestep-run-YYYY-MM-DD.png", () => {
  assert.equal(formatStickerPace(272.4), "4'32\"");
  assert.equal(formatStickerPace(0), "-");
  assert.equal(formatStickerPaceColon(271.4), "4:31");
  assert.equal(formatStickerPaceColon(0), "-");
  assert.equal(formatStickerClock(3601), "1:00:01");
  assert.equal(formatStickerClock(2713), "45:13");
  assert.equal(formatStickerDurationCompact(2617), "43m 37s");
  assert.equal(formatStickerDurationCompact(5223), "1h 27m 3s");
  assert.equal(formatStickerDurationCompact(0), "-");
  assert.equal(formatStickerKm(13.22), "13.22");
  assert.equal(formatStickerKm(10.007), "10.01");
  assert.equal(formatStickerDateDot("2026-12-22"), "2026.12.22 (TUE)");
  assert.equal(formatStickerShortDate("2026-12-25"), "12/25 (FRI)");
  assert.equal(formatStickerWeekday("2026-12-25"), "FRI");
  assert.equal(formatStickerWeekday("2026-12-27"), "SUN");
  assert.equal(formatStickerWeekdayFullEn("2026-12-25"), "FRIDAY");
  assert.equal(formatStickerMonthDayUpper("2026-12-25"), "DEC 25");
  assert.equal(formatStickerDateUpper("2026-12-25"), "DEC 25, 2026");
  assert.equal(formatStickerPassNo("2026-12-25"), "NO. 1225");
  assert.equal(formatStickerPassNo(""), "NO. ----");
  assert.equal(stickerFileName("2026-12-22"), "onestep-run-2026-12-22.png");
  assert.equal(stickerFileName(""), "onestep-run.png");
});

test("활동명 영문 표기 — PNG 내부 ALL-ENGLISH (TREADMILL RUN / OUTDOOR RUN / TRAIL RUN / RUN)", () => {
  assert.equal(stickerActivityLabelEn("트레드밀 러닝"), "TREADMILL RUN");
  assert.equal(stickerActivityLabelEn("야외 러닝"), "OUTDOOR RUN");
  assert.equal(stickerActivityLabelEn("트레일 러닝"), "TRAIL RUN");
  assert.equal(stickerActivityLabelEn("트랙 러닝"), "TRACK RUN");
  assert.equal(stickerActivityLabelEn("러닝"), "RUN");
  assert.equal(stickerActivityLabelEn("TREADMILL_RUNNING"), "TREADMILL RUN");
  assert.equal(stickerActivityLabel("OUTDOOR_RUN"), "야외 러닝");
});

test("buildStickerRecord — 페이스 자동 계산 · 활동 코드 표기 · 심박 유효성", () => {
  const rec = buildStickerRecord({
    id: "x",
    dateKey: "2026-12-22",
    distanceKm: "13.22",
    durationSec: 3601,
    avgHr: 128,
    maxHr: 149,
    activityRaw: "TREADMILL_RUN",
    laps: REAL_LAPS,
  });
  assert.equal(rec.paceSecPerKm, 272);
  assert.equal(rec.activityLabel, "트레드밀 러닝");
  assert.equal(rec.avgHr, 128);
  assert.equal(rec.maxHr, 149);
  assert.equal(buildStickerRecord({ id: "y", dateKey: "2026-12-22", distanceKm: 5, activityRaw: "OUTDOOR_RUN" }).activityLabel, "야외 러닝");
  assert.equal(buildStickerRecord({ id: "z", dateKey: "2026-12-22", distanceKm: 5, avgHr: 5 }).avgHr, null);
  assert.equal(buildStickerRecord({ id: "m", dateKey: "2026-12-25", distanceKm: 10.01, durationSec: 2773, source: "manual" }).source, "manual");
});

test("extractStickerLapsFromRaw — raw_payload.laps(camelCase) 를 랩 배열로 정규화 (없으면 빈 배열)", () => {
  const laps = extractStickerLapsFromRaw(RAW_WITH_LAPS);
  assert.equal(laps.length, 4);
  assert.deepEqual(laps.map((l) => l.index), [1, 2, 3, 4]);
  assert.equal(laps[0].distanceKm, 1);
  assert.equal(laps[0].durationSeconds, 316);
  assert.equal(laps[0].paceSecPerKm, 315.97);
  assert.equal(laps[0].avgHr, 99);
  assert.equal(laps[3].distanceKm, 0.225);
  assert.equal(laps[3].avgHr, 128);
  // 랩 키가 없으면 가짜로 만들지 않는다
  assert.deepEqual(extractStickerLapsFromRaw({ activityType: "RUNNING" }), []);
  assert.deepEqual(extractStickerLapsFromRaw(null), []);
  // lapDTOs(미터 단위) 형태도 인식
  const dto = extractStickerLapsFromRaw({ lapDTOs: [{ distance: 1000, duration: 300, averageHR: 140 }] });
  assert.equal(dto.length, 1);
  assert.equal(dto[0].distanceKm, 1);
  assert.equal(dto[0].paceSecPerKm, 300);
});

test("심박 훈련 존 배지 — HRmax 비율 5구간 영문 라벨 (Z1 RECOVERY ~ Z5 VO2 MAX)", () => {
  assert.equal(computeStickerZone(null, 175), null);
  assert.equal(computeStickerZone(100, 175)?.key, "z1"); // 57%
  assert.equal(computeStickerZone(128, 175)?.key, "z2"); // 73%
  assert.equal(computeStickerZone(128, 175)?.percent, 73);
  assert.equal(computeStickerZone(128, 175)?.label, "Z2 · AEROBIC");
  assert.equal(computeStickerZone(140, 175)?.label, "Z3 · TEMPO"); // 80%
  assert.equal(computeStickerZone(150, 175)?.label, "Z4 · THRESHOLD"); // 86%
  assert.equal(computeStickerZone(160, 175)?.label, "Z4 · THRESHOLD"); // 91%
  assert.equal(computeStickerZone(165, 175)?.key, "z5"); // 94%
  assert.equal(computeStickerZone(170, 175)?.label, "Z5 · VO2 MAX"); // 97%
  assert.deepEqual(
    STICKER_HR_ZONES.map((z) => z.label),
    ["Z1 · RECOVERY", "Z2 · AEROBIC", "Z3 · TEMPO", "Z4 · THRESHOLD", "Z5 · VO2 MAX"],
  );
});

test("KM Splits — 실제 1km 랩 13개만 (부분 랩 제외) · 가장 빠른 랩이 100% 막대", () => {
  const km = extractKmSplits(REAL_LAPS);
  assert.equal(km.length, 13);
  assert.ok(km.every((s) => !s.isPartial));
  assert.equal(km[0].label, "1");
  assert.equal(km[0].paceLabel, "5'16\"");
  const fastest = km.reduce((a, b) => (b.paceSecPerKm < a.paceSecPerKm ? b : a));
  assert.equal(fastest.index, 6);
  assert.equal(fastest.barPct, 100);
  assert.ok(km.every((s) => s.barPct >= 35 && s.barPct <= 100));
  const slowest = km.reduce((a, b) => (b.paceSecPerKm > a.paceSecPerKm ? b : a));
  assert.equal(slowest.barPct, 35);
});

test("랩타임 스플릿 — 워치 랩 14개 전체, 마지막 0.225km 부분 랩 표시", () => {
  const laps = extractLapSplits(REAL_LAPS);
  assert.equal(laps.length, 14);
  assert.equal(laps[0].label, "LAP 1");
  assert.equal(laps[13].label, "LAP 14");
  assert.equal(laps[13].isPartial, true);
  assert.equal(laps[13].distanceKm, 0.23);
  assert.equal(laps[0].isPartial, false);
});

test("스플릿 데이터가 없으면 빈 배열 + 원스텝 고정 안내 문구 (가짜 숫자 생성 금지)", () => {
  assert.deepEqual(extractKmSplits([]), []);
  assert.deepEqual(extractLapSplits(null), []);
  // 400m 간격주 랩만 있으면 KM Splits 는 없다
  const intervals = [{ index: 1, distanceKm: 0.4, durationSeconds: 90, paceSecPerKm: 225 }];
  assert.deepEqual(extractKmSplits(intervals), []);
  assert.equal(extractLapSplits(intervals).length, 1);

  const rec = buildStickerRecord({ id: "a", dateKey: "2026-12-25", distanceKm: 9.66, durationSec: 2617, avgHr: 142 });
  const vm = buildStickerViewModel(rec);
  assert.equal(vm.hasKmSplits, false);
  assert.equal(vm.hasLapSplits, false);
  assert.equal(stickerTemplateNotice("kmSplits", vm), STICKER_NO_SPLIT_MESSAGE);
  assert.equal(stickerTemplateNotice("lapSplits", vm), STICKER_NO_SPLIT_MESSAGE);
  assert.equal(stickerTemplateNotice("fullStack", vm), null);
  assert.equal(stickerTemplateNotice("pillCloud", vm), null);
  assert.equal(stickerTemplateNotice("racePass", vm), null);
  assert.equal(
    STICKER_NO_SPLIT_MESSAGE,
    "이 기록엔 구간/랩 상세 데이터가 없어요",
  );
  assert.equal(STICKER_NO_SPLIT_TITLE, "이 기록엔 구간/랩 상세 데이터가 없어요");
  assert.equal(STICKER_NO_SPLIT_SUB, "앞으로 새로 뛰는 가민 러닝부터 자동으로 채워져요");
  // 기술 용어(activityDetails)를 넣지 않은 쉬운 문구
  assert.ok(!STICKER_NO_SPLIT_TITLE.includes("activityDetails"));
  assert.ok(!STICKER_NO_SPLIT_SUB.includes("activityDetails"));
});

test("뷰모델 — 실데이터(13.22km · 1:00:01 · 평균 128bpm)로 스플릿 · 존 배지가 켜진다", () => {
  const rec = buildStickerRecord({
    id: "d953b80f",
    dateKey: "2026-12-22",
    distanceKm: 13.22,
    durationSec: 3601,
    avgHr: 128,
    maxHr: 149,
    activityLabel: "트레드밀 러닝",
    laps: REAL_LAPS,
  });
  const vm = buildStickerViewModel(rec, { hrMax: 175 });
  assert.equal(vm.distance, "13.22");
  assert.equal(vm.distanceText, "13.22 km");
  assert.equal(vm.pace, "4'32\"");
  assert.equal(vm.clock, "1:00:01");
  assert.equal(vm.dateDot, "2026.12.22 (TUE)");
  assert.equal(vm.dateShort, "12/22 (TUE)");
  assert.equal(vm.weekday, "TUE");
  assert.equal(vm.avgHrText, "128 bpm");
  assert.equal(vm.maxHrText, "149 bpm");
  assert.equal(vm.hrLine, "AVG HR 128 bpm · MAX HR 149 bpm");
  assert.equal(vm.paceColon, "4:32");
  assert.equal(vm.paceColonText, "4:32 /km");
  assert.equal(vm.timeCompact, "1h 0m 1s");
  assert.equal(vm.monthDayUpper, "DEC 22");
  assert.equal(vm.dateUpper, "DEC 22, 2026");
  assert.equal(vm.weekdayFullEn, "TUESDAY");
  assert.equal(vm.passNo, "NO. 1222");
  assert.equal(vm.zone?.label, "Z2 · AEROBIC");
  assert.equal(vm.activityLabelEn, "TREADMILL RUN");
  assert.equal(vm.activityLabel, "트레드밀 러닝");
  // 값이 없으면 영문 텍스트도 null — 지어내지 않는다
  assert.equal(vm.cadenceText, null);
  assert.equal(vm.caloriesText, null);
  assert.equal(vm.elevationGainText, null);
  assert.equal(vm.hasCadence, false);
  assert.equal(vm.hasElevation, false);
  assert.equal(vm.kmSplits.length, 13);
  assert.equal(vm.lapSplits.length, 14);
  assert.equal(stickerTemplateNotice("kmSplits", vm), null);
  assert.equal(stickerTemplateNotice("lapSplits", vm), null);

  // 심박 없는 기록 → 심박 관련 스탯은 자동 생략 (가짜 0 금지)
  const noHr = buildStickerViewModel(buildStickerRecord({ id: "b", dateKey: "2026-12-21", distanceKm: 10.59, durationSec: 2778 }));
  assert.equal(noHr.zone, null);
  assert.equal(noHr.avgHr, null);
  assert.equal(stickerTemplateNotice("fullStack", noHr), null);
});

test("스플릿 행 레이아웃 — 13행은 행 피치를 33% 좁히고 상·하 대칭으로 세로 중앙에 모은다", () => {
  const L = computeSplitLayout(13);
  assert.equal(STICKER_SPLIT_MAX_ROW_STEP, 56);
  // 기존 13행 피치 82px → 56px (약 31.7% 축소)
  assert.equal(L.rowH, 56);
  assert.ok(L.rowH <= Math.round(82 * 0.68));
  // 막대는 여전히 두껍고(34px), 행 사이 간격은 기존 42px → 22px
  assert.equal(L.barH, 34);
  assert.equal(L.rowH - L.barH, 22);
  // 라벨·페이스 글자 크기는 34px 유지 (가독성 무변)
  assert.equal(L.labelSize, 34);
  assert.equal(L.paceSize, 34);
  // 상단 부제(y≈410)와 하단 로고(y≈1646) 사이 중앙: 양쪽 여백 동일
  assert.equal(L.startY, 664);
  assert.equal(L.endY, 1392);
  assert.equal(L.startY - 410, 1646 - L.endY);
  assert.equal(L.startY + L.blockH / 2, STICKER_SPLIT_CENTER_Y);
  assert.equal(L.overflowNoteY, null);
});

test("GPS 코스 라인 — raw_payload.routePoints 추출 · 잘못된 좌표는 버린다", () => {
  const raw = {
    activityType: "RUNNING",
    routePoints: [
      [37.5, 127],
      [37.501, 127.001],
      [91, 127.002], // 위도 범위 밖
      [37.502, 181], // 경도 범위 밖
      [NaN, 127.003],
      [37.503, 127.003],
    ],
  };
  const pts = extractRoutePointsFromRaw(raw);
  assert.equal(pts.length, 3);
  assert.deepEqual(pts[1], [37.501, 127.001]);
  assert.deepEqual(pts[2], [37.503, 127.003]);
  assert.deepEqual(extractRoutePointsFromRaw({ activityType: "TREADMILL_RUNNING" }), []);
  assert.deepEqual(extractRoutePointsFromRaw(null), []);
  assert.deepEqual(extractRoutePointsFromRaw({ routePoints: "bad" }), []);
  // 중첩 구조도 인식
  assert.equal(extractRoutePointsFromRaw({ activity: { routePoints: [[37.5, 127], [37.51, 127.01]] } }).length, 2);
});

test("GPS 코스 라인 — 좌표 2개 미만이면 안내 문구 (트레드밀 등), 기술 용어 금지", () => {
  assert.equal(STICKER_NO_ROUTE_TITLE, "이 기록엔 GPS 코스 데이터가 없어요");
  assert.equal(STICKER_NO_ROUTE_SUB, "야외 러닝을 가민으로 뛰면 코스 선이 자동으로 그려져요");
  assert.ok(!/activityDetails|routePoints|samples/i.test(STICKER_NO_ROUTE_TITLE + STICKER_NO_ROUTE_SUB));

  const rec = buildStickerRecord({
    id: "t",
    dateKey: "2026-12-25",
    distanceKm: 9.66,
    durationSec: 2617,
    activityLabel: "트레드밀 러닝",
    routePoints: [[37.5, 127]],
  });
  const vm = buildStickerViewModel(rec);
  assert.equal(vm.hasRoutePoints, false);
  assert.equal(stickerTemplateNotice("route", vm), STICKER_NO_ROUTE_TITLE);

  const outdoor = buildStickerViewModel(
    buildStickerRecord({
      id: "o",
      dateKey: "2026-12-25",
      distanceKm: 10.2,
      durationSec: 2700,
      activityLabel: "야외 러닝",
      routePoints: [
        [37.5, 127],
        [37.51, 127.01],
      ],
    }),
  );
  assert.equal(outdoor.hasRoutePoints, true);
  assert.equal(outdoor.routePoints.length, 2);
  assert.equal(stickerTemplateNotice("route", outdoor), null);
});

test("projectStickerRoute — cos(평균 위도) 로 경도 비율을 보정하고 박스 안에 균일 스케일로 맞춘다", () => {
  // 같은 위도(37.5°): 경도 0.01° 는 약 0.01×cos(37.5°)=0.00793 → 남북 0.01° 보다 짧게 그려져야 한다
  const box = { x: 100, y: 200, width: 400, height: 400 };
  const route = [
    [37.5, 127.0],
    [37.5, 127.01],
    [37.51, 127.01],
    [37.51, 127.0],
  ];
  const px = projectStickerRoute(route, box);
  assert.equal(px.length, 4);
  // 전체 span 은 박스에 꽉 차고(위도 span 이 더 커서 세로 400px 기준 스케일)
  const xs = px.map((p) => p.x);
  const ys = px.map((p) => p.y);
  const widthPx = Math.max(...xs) - Math.min(...xs);
  const heightPx = Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(heightPx - 400) < 0.01, `heightPx=${heightPx}`);
  const avgLat = (37.5 + 37.5 + 37.51 + 37.51) / 4;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  assert.ok(Math.abs(widthPx / heightPx - cosLat) < 1e-6, `ratio=${widthPx / heightPx}`);
  // 위도가 클수록(북쪽) 위쪽 = 작은 y
  assert.ok(px[2].y < px[0].y);
  // 좌표 없으면 빈 배열
  assert.deepEqual(projectStickerRoute([], box), []);
  assert.deepEqual(projectStickerRoute([], box), []);
});

test("스플릿 행 레이아웃 — 20행·20행+ 오버플로에서도 겹침·잘림 없음", () => {
  // 정확히 20행 (오버플로 안내 없음)
  const L20 = computeSplitLayout(20);
  assert.ok(L20.rowH <= STICKER_SPLIT_MAX_ROW_STEP && L20.rowH >= 54, `rowH=${L20.rowH}`);
  assert.ok(L20.startY >= STICKER_SPLIT_AREA_TOP);
  assert.ok(L20.endY <= STICKER_SPLIT_AREA_BOTTOM);
  assert.ok(L20.barH >= 32 && L20.labelSize >= 32, `barH=${L20.barH} font=${L20.labelSize}`);
  assert.equal(L20.overflowNoteY, null);

  // 25행 → 20행만 표시 + "… 외 5랩" 안내
  assert.equal(STICKER_SPLIT_MAX_ROWS, 20);
  const L25 = computeSplitLayout(20, { hasOverflow: true });
  assert.ok(L25.rowH <= STICKER_SPLIT_MAX_ROW_STEP && L25.rowH >= 54, `rowH=${L25.rowH}`);
  assert.ok(L25.startY >= STICKER_SPLIT_AREA_TOP);
  assert.ok(L25.endY <= STICKER_SPLIT_AREA_BOTTOM_OVERFLOW);
  assert.ok(L25.overflowNoteY != null && L25.overflowNoteY > L25.endY);
  // 안내 문구(글자 아래끝 ≈ 기준선+6)가 ONESTEP 로고 상단(y≈1646)을 넘지 않는다
  assert.ok(L25.overflowNoteY + 8 < 1646);

  // 30행(초과분 안내)도 동일하게 안전
  const L30 = computeSplitLayout(20, { hasOverflow: true });
  assert.deepEqual(L30, L25);

  // 어떤 행 수에서도 행 슬롯이 서로 겹치지 않는다 (barH < rowH)
  for (let n = 1; n <= 20; n++) {
    for (const hasOverflow of [false, true]) {
      const L = computeSplitLayout(n, { hasOverflow });
      assert.ok(L.barH < L.rowH, `n=${n} barH=${L.barH} rowH=${L.rowH}`);
      assert.ok(L.labelSize + 12 <= L.rowH, `n=${n} label=${L.labelSize} rowH=${L.rowH}`);
      assert.ok(L.startY >= STICKER_SPLIT_AREA_TOP, `n=${n} top`);
      const bottom = hasOverflow ? STICKER_SPLIT_AREA_BOTTOM_OVERFLOW : STICKER_SPLIT_AREA_BOTTOM;
      assert.ok(L.endY <= bottom, `n=${n} bottom`);
    }
  }
  // 1~3행도 상한 피치(56)로 지나치게 퍼지지 않는다
  assert.equal(computeSplitLayout(1).rowH, 56);
  assert.equal(computeSplitLayout(3).rowH, 56);
  // 0 이하 입력도 안전
  assert.equal(computeSplitLayout(0).rowH, 56);
});

test("추가 메트릭 — raw_payload 케이던스 · 칼로리 · 오르막 · 내리막 추출 (값 없으면 null)", () => {
  const empty = { cadenceSpm: null, caloriesKcal: null, elevationGainM: null, elevationLossM: null };
  // 2026-12-25 12.25km 야외 러닝 raw_payload 실제 키 모양
  assert.deepEqual(
    extractStickerMetricsFromRaw({
      averageRunCadenceInStepsPerMinute: 184.9,
      activeKilocalories: 897,
      totalElevationGainInMeters: 95,
      totalElevationLossInMeters: 78,
    }),
    { cadenceSpm: 185, caloriesKcal: 897, elevationGainM: 95, elevationLossM: 78 },
  );
  // runCadence / calories 별칭
  assert.deepEqual(extractStickerMetricsFromRaw({ runCadence: 172.4, calories: 420 }), {
    cadenceSpm: 172,
    caloriesKcal: 420,
    elevationGainM: null,
    elevationLossM: null,
  });
  // 중첩 구조
  assert.equal(extractStickerMetricsFromRaw({ summary: { activeKilocalories: 300 } }).caloriesKcal, 300);
  // 트레드밀·null·비정상 값은 버린다
  assert.deepEqual(extractStickerMetricsFromRaw({ activityType: "TREADMILL_RUNNING" }), empty);
  assert.deepEqual(extractStickerMetricsFromRaw(null), empty);
  assert.deepEqual(
    extractStickerMetricsFromRaw({ averageRunCadenceInStepsPerMinute: 5, activeKilocalories: 0, totalElevationGainInMeters: 0 }),
    empty,
  );
});

test("뷰모델 — 케이던스 · 칼로리 · 고도 영문 텍스트 + 4번/9번 메트릭 줄 (값 있을 때만)", () => {
  const rec = buildStickerRecord({
    id: "m",
    dateKey: "2026-12-25",
    distanceKm: 12.25,
    durationSec: 4070,
    avgHr: 158,
    maxHr: 186,
    activityLabel: "야외 러닝",
    cadenceSpm: 185,
    caloriesKcal: 897,
    elevationGainM: 95,
    elevationLossM: 78,
  });
  const vm = buildStickerViewModel(rec, { hrMax: 175 });
  assert.equal(vm.activityLabelEn, "OUTDOOR RUN");
  assert.equal(vm.dateDot, "2026.12.25 (FRI)");
  assert.equal(vm.cadenceText, "185 spm");
  assert.equal(vm.caloriesText, "897 kcal");
  assert.equal(vm.elevationGainText, "↑ 95 m");
  assert.equal(vm.elevationLossText, "↓ 78 m");
  assert.equal(vm.hasCadence && vm.hasCalories && vm.hasElevation, true);
  assert.equal(vm.zone?.label, "Z4 · THRESHOLD"); // 158/175 = 90%
  assert.equal(vm.zone?.percent, 90);
  assert.equal(vm.hrLine, "AVG HR 158 bpm · MAX HR 186 bpm");
  assert.equal(stickerExtraMetricsLine(vm), "CADENCE 185 spm · CAL 897 kcal · ELEV ↑ 95 m · LOSS ↓ 78 m");
  assert.deepEqual(
    stickerMapStatParts(vm).map((p) => `${p.label} ${p.value}`),
    ["AVG HR 158 bpm", "CAD 185 spm", "CAL 897 kcal", "ELEV ↑ 95 m", "LOSS ↓ 78 m"],
  );

  // 값이 일부만 있을 때는 있는 것만
  const partial = buildStickerViewModel(
    buildStickerRecord({ id: "p", dateKey: "2026-12-25", distanceKm: 5, durationSec: 1500, caloriesKcal: 300 }),
  );
  assert.deepEqual(stickerExtraMetricParts(partial).map((p) => p.key), ["cal"]);
  assert.equal(stickerExtraMetricsLine(partial), "CAL 300 kcal");
  assert.equal(partial.hasHr, false);
});

test("오리지널 7종 데이터 — Full Stack 행 · 3×2 그리드 · Outline Pill Cloud 3줄 태그", () => {
  const vm = buildStickerViewModel(
    buildStickerRecord({
      id: "orig",
      dateKey: "2026-12-25",
      distanceKm: 9.66,
      durationSec: 2617,
      avgHr: 142,
      maxHr: 174,
      cadenceSpm: 156,
      caloriesKcal: 552,
      activityLabel: "트레드밀 러닝",
    }),
    { hrMax: 175 },
  );
  // 1번 Full Vertical Stack — 6행 (값 없는 항목은 생략)
  assert.deepEqual(stickerStatRows(vm), [
    { label: "Distance", value: "9.66 km" },
    { label: "Pace", value: "4:31 /km" },
    { label: "Time", value: "43m 37s" },
    { label: "Cal", value: "552 Cal" },
    { label: "Avg HR", value: "142 bpm" },
    { label: "Avg Cadence", value: "156 spm" },
  ]);
  // 6번 Left 3×2 Grid — [Distance, Pace, Avg HR, Time, Cal, Avg Cadence]
  assert.deepEqual(
    stickerGridCells(vm).map((c) => (c ? `${c.label}=${c.value}` : null)),
    ["Distance=9.66 km", "Pace=4:31 /km", "Avg HR=142 bpm", "Time=43m 37s", "Cal=552 Cal", "Avg Cadence=156 spm"],
  );
  // 3번 Outline Pill Cloud — 좌측 정렬 3줄 태그 (1줄만 포인트 컬러 엠블럼 태그)
  assert.deepEqual(
    stickerTagCloudRows(vm).map((row) => row.map((p) => p.text ?? "")),
    [
      ["ONESTEP", "DEC 25"],
      ["9.66 KM", "4:31 /KM", "43M 37S"],
      ["142 BPM", "156 SPM", "552 CAL"],
    ],
  );
  const cloud = stickerTagCloudRows(vm);
  assert.deepEqual(cloud[0][0], { emblem: true, accent: true, bold: true, text: "ONESTEP" });
  assert.ok(!cloud[1].some((p) => p.accent || p.emblem), "2·3줄은 포인트 컬러 엠블럼 없음");

  // 오르내리막 · 케이던스 · 심박이 없으면 해당 태그/행은 생략된다 (가짜 0 금지)
  const bare = buildStickerViewModel(
    buildStickerRecord({ id: "bare", dateKey: "2026-12-25", distanceKm: 5, durationSec: 1500 }),
  );
  assert.deepEqual(stickerStatRows(bare).map((r) => r.label), ["Distance", "Pace", "Time"]);
  assert.deepEqual(
    stickerGridCells(bare).map((c) => (c ? c.label : null)),
    ["Distance", "Pace", null, "Time", null, null],
  );
  assert.deepEqual(
    stickerTagCloudRows(bare).map((row) => row.map((p) => p.text ?? "")),
    [
      ["ONESTEP", "DEC 25"],
      ["5 KM", "5:00 /KM", "25M 0S"],
    ],
  );
  const uphill = buildStickerViewModel(
    buildStickerRecord({
      id: "hill",
      dateKey: "2026-12-25",
      distanceKm: 16.25,
      durationSec: 5223,
      avgHr: 121,
      cadenceSpm: 174,
      caloriesKcal: 934,
      elevationGainM: 159,
      elevationLossM: 122,
    }),
  );
  assert.deepEqual(stickerTagCloudRows(uphill)[2].map((p) => p.text), [
    "121 BPM",
    "174 SPM",
    "934 CAL",
    "ELEV +159 M",
    "LOSS -122 M",
  ]);
});

test("지도 포스터(11번) — OpenStreetMap 타일 URL · 크레딧 · 다크 필터 · GPS 없으면 한글 안내(모달)", () => {
  assert.equal(STICKER_TEMPLATES[10].id, "mapPoster");
  assert.equal(STICKER_MAP_TILE_PX, 256);
  assert.equal(STICKER_MAP_ATTRIBUTION, "© OpenStreetMap contributors");
  assert.equal(stickerMapTileUrl(13, 6994, 3233), "https://tile.openstreetmap.org/13/6994/3233.png");
  // 경도 타일 인덱스는 세계 한 바퀴로 감싼다
  assert.equal(stickerMapTileUrl(2, -1, 1), "https://tile.openstreetmap.org/2/3/1.png");
  assert.ok(!stickerMapTileUrl(13, 6994, 3233).includes("cartocdn"), "CartoDB 제거");
  assert.ok(STICKER_MAP_DARK_FILTER.includes("invert(1)"));
  assert.ok(STICKER_MAP_DARK_FILTER.includes("hue-rotate(180deg)"));

  const noRoute = buildStickerViewModel(
    buildStickerRecord({ id: "t", dateKey: "2026-12-25", distanceKm: 9.66, durationSec: 2617, activityLabel: "트레드밀 러닝" }),
  );
  assert.equal(stickerTemplateNotice("mapPoster", noRoute), STICKER_NO_ROUTE_TITLE);
  const route = [];
  for (let i = 0; i < 200; i += 1) route.push([37.517 + 0.0145 * (i / 199), 127.006 - 0.105 * (i / 199)]);
  const outdoor = buildStickerViewModel(
    buildStickerRecord({ id: "o", dateKey: "2026-12-25", distanceKm: 12.25, durationSec: 4070, activityLabel: "야외 러닝", routePoints: route }),
  );
  assert.equal(stickerTemplateNotice("mapPoster", outdoor), null);
});

test("computeStickerMapView — 코스가 박스에 꽉 차게 들어오는 최대 zoom · 웹 메르카토르 · 캔버스 전체 타일", () => {
  const route = [];
  for (let i = 0; i < 200; i += 1) route.push([37.517 + 0.0145 * (i / 199), 127.006 - 0.105 * (i / 199)]);
  const view = computeStickerMapView(route, { width: 1080, height: 1920 });
  assert.ok(view);
  const xs = view.points.map((p) => p.x);
  const ys = view.points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  assert.ok(maxX - minX <= STICKER_MAP_ROUTE_BOX.width + 0.01, "width fit");
  assert.ok(maxY - minY <= STICKER_MAP_ROUTE_BOX.height + 0.01, "height fit");
  // 한 단계 더 확대하면 박스를 넘친다 (가장 확대된 zoom)
  const a = lngLatToWorldPixel(37.5315, 126.901, view.zoom + 1);
  const b = lngLatToWorldPixel(37.517, 127.006, view.zoom + 1);
  assert.ok(Math.abs(a.x - b.x) > STICKER_MAP_ROUTE_BOX.width || Math.abs(a.y - b.y) > STICKER_MAP_ROUTE_BOX.height);
  // 코스 bbox 중심 = 박스 중심
  assert.ok(Math.abs((minX + maxX) / 2 - (STICKER_MAP_ROUTE_BOX.x + STICKER_MAP_ROUTE_BOX.width / 2)) < 0.01);
  assert.ok(Math.abs((minY + maxY) / 2 - (STICKER_MAP_ROUTE_BOX.y + STICKER_MAP_ROUTE_BOX.height / 2)) < 0.01);
  // 위도가 클수록(북쪽) 위쪽
  assert.ok(view.points[199].y < view.points[0].y);
  // 타일이 캔버스 전체를 덮는다
  const covered = view.tiles.reduce((sum, t) => sum + t.size * t.size, 0);
  assert.ok(covered >= 1080 * 1920 * 0.999, `covered=${covered}`);
  assert.ok(view.tiles.length <= 60, `tiles=${view.tiles.length}`);
  assert.ok(view.tiles.every((t) => t.z === view.zoom && t.size === 256));
  // 좌표 2개 미만 → null
  assert.equal(computeStickerMapView([[37.5, 127]], { width: 1080, height: 1920 }), null);
  assert.equal(computeStickerMapView([], { width: 1080, height: 1920 }), null);
});

test("PNG 내부 문구 ALL-ENGLISH — 한글 금지 (모달 안내 배너 상수만 한글)", () => {
  const hangul = /[\uAC00-\uD7AF]/;
  const pngStrings = [
    STICKER_PNG_NO_SPLIT_TITLE,
    STICKER_PNG_NO_SPLIT_SUB,
    STICKER_PNG_NO_HR_TITLE,
    STICKER_PNG_NO_ROUTE_TITLE,
    STICKER_PNG_NO_ROUTE_SUB,
    STICKER_MAP_ATTRIBUTION,
    STICKER_BRAND,
    ...STICKER_HR_ZONES.map((z) => z.label),
    stickerActivityLabelEn("트레드밀 러닝"),
    stickerActivityLabelEn("야외 러닝"),
    stickerActivityLabelEn("트레일 러닝"),
    stickerActivityLabelEn("트랙 러닝"),
    stickerActivityLabelEn("러닝"),
    formatStickerDateDot("2026-12-25"),
    formatStickerShortDate("2026-12-25"),
    formatStickerWeekday("2026-12-25"),
  ];
  for (const s of pngStrings) assert.ok(!hangul.test(s), `PNG 문구에 한글: ${s}`);
  assert.equal(STICKER_PNG_NO_SPLIT_TITLE, "NO SPLIT DATA");
  assert.equal(STICKER_PNG_NO_ROUTE_TITLE, "NO GPS DATA");
  assert.equal(STICKER_PNG_NO_HR_TITLE, "NO HR DATA");
  // 모달 하단 안내 배너는 친절한 한글 유지
  assert.ok(hangul.test(STICKER_NO_SPLIT_TITLE) && hangul.test(STICKER_NO_ROUTE_TITLE));
});
