/**
 * lib/vdot-hr-zones.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/vdot-hr-zones.test.mjs   (OneStep-Coach 폴더에서)
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_HR_MAX,
  DEFAULT_SESSION_TAB,
  HR_MAX_MAX,
  HR_MAX_MIN,
  SESSION_TABS,
  buildEasySession,
  buildHrZones,
  buildIntervalSession,
  buildLactateCurve,
  buildLtRanges,
  buildMarathonSession,
  buildRepetitionSession,
  buildSessionForTab,
  buildSessionShareText,
  buildThresholdSession,
  clampHrMax,
  computeRunIntensity,
  estimateZoneLabel,
  formatMinuteLabel,
  formatPaceMinSec,
  formatPaceRange,
  getSessionTab,
  hrSettingsStorageKey,
  isValidHrRest,
  karvonenActive,
  lactateAtPct,
  normalizeGarminMaxHr,
  parseStoredHrSettings,
  pickSessionOption,
  plainCoachText,
  serializeHrSettings,
} from "../lib/vdot-hr-zones.ts";
import { buildVdotResultFromVdot, formatRaceTime } from "../lib/vdot.ts";

const PACES = {
  E: { fast: 274, slow: 328 },
  M: { fast: 247, slow: 271 },
  T: { fast: 238, slow: 249 },
  I: { fast: 214, slow: 223 },
  R: { fast: 185, slow: 206 },
};

test("HRmax 175 기본 구간은 스크린샷과 같다 (96~114 … 166~175)", () => {
  const zones = buildHrZones({ hrMax: DEFAULT_HR_MAX });
  const pairs = zones.map((z) => [z.key, z.low, z.high]);
  assert.deepEqual(pairs, [
    ["z1", 96, 114],
    ["z2", 114, 131],
    ["z3", 131, 144],
    ["subThreshold", 144, 154],
    ["threshold", 154, 161],
    ["race10k", 161, 166],
    ["vo2max", 166, 175],
  ]);
});

test("HRmax 를 바꾸면 7개 구간이 즉시 다시 계산된다", () => {
  const zones = buildHrZones({ hrMax: 190 });
  assert.equal(zones[0].low, Math.round((190 * 55) / 100));
  assert.equal(zones[6].high, 190);
  assert.ok(zones.every((z) => z.low < z.high));
  // 경계는 이어진다
  for (let i = 0; i < zones.length - 1; i += 1) assert.equal(zones[i].high, zones[i + 1].low);
});

test("clampHrMax 는 140~210 범위로 제한한다", () => {
  assert.equal(clampHrMax(100), 140);
  assert.equal(clampHrMax(999), 210);
  assert.equal(clampHrMax(Number.NaN), DEFAULT_HR_MAX);
});

test("121 bpm / HRmax 175 → 69.1%, 저강도 유산소 훈련 영역으로 추정", () => {
  const r = computeRunIntensity({ avgHr: 121, hrMax: 175 });
  assert.ok(r);
  assert.equal(r.percent, 69.1);
  assert.equal(r.mode, "hrmax");
  assert.equal(estimateZoneLabel(r.clamped), "저강도 유산소 훈련 영역으로 추정");
});

test("평균 심박수가 없으면 강도 계산은 null", () => {
  assert.equal(computeRunIntensity({ avgHr: null, hrMax: 175 }), null);
});

test("추정 LT1 은 131~144, LT2 는 154~161 (HRmax 175)", () => {
  const lt = buildLtRanges({ hrMax: 175 });
  assert.deepEqual(lt.lt1, { low: 131, high: 144 });
  assert.deepEqual(lt.lt2, { low: 154, high: 161 });
});

test("안정시 심박수 입력 + 카르보넨 토글 → %HRR 기준으로 바뀐다", () => {
  assert.equal(isValidHrRest(50, 175), true);
  assert.equal(isValidHrRest(20, 175), false);
  assert.equal(isValidHrRest(160, 175), false);
  assert.equal(karvonenActive(175, null, true), false);
  assert.equal(karvonenActive(175, 50, true), true);

  const zMax = buildHrZones({ hrMax: 175 });
  const zHrr = buildHrZones({ hrMax: 175, hrRest: 50, useKarvonen: true });
  // Z2 65~75%: 50 + 125*0.65 = 131.25 → 131 / 50 + 125*0.75 = 143.75 → 144
  assert.equal(zHrr[1].low, 131);
  assert.equal(zHrr[1].high, 144);
  assert.ok(zHrr[1].low > zMax[1].low, "카르보넨 구간은 같은 비율에서 더 높은 bpm");

  // 카르보넨 강도: (121-50)/(175-50) = 56.8%
  const r = computeRunIntensity({ avgHr: 121, hrMax: 175, hrRest: 50, useKarvonen: true });
  assert.ok(r);
  assert.equal(r.mode, "hrr");
  assert.equal(r.percent, 56.8);
});

test("Sub-Threshold 12분 × 3 세션 — 워밍업·세트·회복·쿨다운과 합계 65분 / 본훈련 36분", () => {
  const s = buildThresholdSession({ hrMax: 175, sets: 3 });
  assert.equal(s.title, "Sub-Threshold 12분 × 3");
  assert.deepEqual(
    s.blocks.map((b) => [b.name, b.minutes]),
    [
      ["워밍업", 15],
      ["1세트", 12],
      ["회복 조깅", 2],
      ["2세트", 12],
      ["회복 조깅", 2],
      ["3세트", 12],
      ["쿨다운", 10],
    ],
  );
  assert.deepEqual(
    s.blocks.filter((b) => b.name.endsWith("세트")).map((b) => b.detail),
    ["145~150 bpm", "148~153 bpm", "150~155 bpm"],
  );
  assert.equal(s.totalMinutes, 65);
  assert.equal(s.mainMinutes, 36);
});

test("세트 수 2/4 토글 — 합계 시간과 세트 목표 심박이 함께 바뀐다", () => {
  const s2 = buildThresholdSession({ hrMax: 175, sets: 2 });
  assert.equal(s2.blocks.length, 5);
  assert.equal(s2.totalMinutes, 15 + 24 + 2 + 10);
  assert.equal(s2.mainMinutes, 24);

  const s4 = buildThresholdSession({ hrMax: 175, sets: 4 });
  assert.equal(s4.blocks.length, 9);
  assert.equal(s4.totalMinutes, 15 + 48 + 6 + 10);
  assert.equal(s4.mainMinutes, 48);
  const set4 = s4.blocks.find((b) => b.name === "4세트");
  assert.equal(set4.detail, "153~158 bpm");
});

test("HRmax 를 바꾸면 세션 목표 심박도 자동 스케일링된다", () => {
  const s = buildThresholdSession({ hrMax: 190, sets: 3 });
  const set1 = s.blocks.find((b) => b.name === "1세트");
  assert.equal(set1.detail, `${Math.round((190 * 82.8) / 100)}~${Math.round((190 * 85.8) / 100)} bpm`);
  assert.notEqual(set1.detail, "145~150 bpm");
});

test("젖산 예시 곡선 — LT1 부근 ~1.9, LT2 부근 ~4.2, 100% ~12.5 mmol/L", () => {
  assert.ok(Math.abs(lactateAtPct(78.5) - 1.9) < 0.1);
  assert.ok(Math.abs(lactateAtPct(90) - 4.2) < 0.15);
  assert.ok(Math.abs(lactateAtPct(100) - 12.5) < 0.01);
  const curve = buildLactateCurve(1);
  assert.equal(curve.length, 51);
  assert.equal(curve[0].pct, 50);
  assert.equal(curve[curve.length - 1].pct, 100);
});

test("페이스 표기", () => {
  assert.equal(formatPaceMinSec(277), "4'37\"");
  assert.equal(formatPaceRange(250, 295), "4'10\"~4'55\"");
});

test("분 표기 — 정수 분과 30초 단위", () => {
  assert.equal(formatMinuteLabel(45), "45분");
  assert.equal(formatMinuteLabel(6), "6분");
  assert.equal(formatMinuteLabel(4.5), "4분 30초");
  assert.equal(formatMinuteLabel(0.75), "45초");
});

test("E·M·T·I·R 가로 탭 — 라벨·선택지·기본 활성 T", () => {
  assert.deepEqual(
    SESSION_TABS.map((t) => [t.key, t.label]),
    [
      ["E", "E · 이지런"],
      ["M", "M · 지속주"],
      ["T", "T · 역치"],
      ["I", "I · 인터벌"],
      ["R", "R · 스피드"],
    ],
  );
  assert.equal(DEFAULT_SESSION_TAB, "T");
  assert.deepEqual(getSessionTab("E").options, [30, 45, 60]);
  assert.equal(getSessionTab("E").defaultValue, 45);
  assert.deepEqual(getSessionTab("M").options, [30, 45, 60]);
  assert.equal(getSessionTab("M").defaultValue, 45);
  assert.deepEqual(getSessionTab("T").options, [2, 3, 4]);
  assert.equal(getSessionTab("T").defaultValue, 3);
  assert.deepEqual(getSessionTab("I").options, [4, 5, 6]);
  assert.equal(getSessionTab("I").defaultValue, 5);
  assert.deepEqual(getSessionTab("R").options, [6, 8, 10]);
  assert.equal(getSessionTab("R").defaultValue, 8);
  assert.equal(pickSessionOption("I", 99), 6);
  assert.equal(pickSessionOption("R", undefined), 8);
});

test("E · 이지런 기본 45분 — 워밍업 5 + 이지런 35 + 정리 5, E 페이스 병기", () => {
  const s = buildEasySession({ hrMax: 175, paces: PACES });
  assert.equal(s.tab, "E");
  assert.equal(s.title, "이지런 45분");
  assert.deepEqual(
    s.blocks.map((b) => [b.name, b.minutes, b.timeLabel]),
    [
      ["워밍업 조깅", 5, "5분"],
      ["이지런", 35, "35분"],
      ["가벼운 정리 · 스트레칭", 5, "5분"],
    ],
  );
  assert.equal(s.blocks[0].detail, "96~114 bpm · Z1");
  assert.equal(s.blocks[1].detail, "96~131 bpm · Z1~Z2 (55~75%)");
  assert.equal(s.blocks[1].paceLabel, "E 4'34\"~5'28\"/km");
  assert.equal(s.totalMinutes, 45);
  assert.equal(s.mainMinutes, 35);
  assert.equal(s.mainValue, "35분");
  assert.equal(s.mainLabelText, "본훈련 시간");
  assert.ok(s.coachTips.length >= 3);
});

test("E · 이지런 30/60분 토글 — 총 시간과 본훈련 시간이 함께 바뀐다", () => {
  const s30 = buildEasySession({ hrMax: 175, minutes: 30 });
  assert.equal(s30.totalMinutes, 30);
  assert.equal(s30.mainMinutes, 20);
  assert.equal(s30.mainValue, "20분");
  assert.equal(s30.blocks[1].timeLabel, "20분");
  assert.equal(s30.blocks[1].paceLabel, undefined);
  assert.equal(s30.blocks.reduce((a, b) => a + b.minutes, 0), 30);

  const s60 = buildEasySession({ hrMax: 175, minutes: 60 });
  assert.equal(s60.totalMinutes, 60);
  assert.equal(s60.mainMinutes, 50);
  assert.equal(s60.mainValue, "50분");
  assert.equal(s60.blocks[1].timeLabel, "50분");
});

test("M · 지속주 기본 45분 — 워밍업 10 + 지속주 45 + 쿨다운 10 = 65분, M 페이스 병기", () => {
  const s = buildMarathonSession({ hrMax: 175, paces: PACES });
  assert.equal(s.tab, "M");
  assert.equal(s.title, "지속주 45분");
  assert.deepEqual(
    s.blocks.map((b) => [b.name, b.minutes, b.timeLabel]),
    [
      ["워밍업", 10, "10분"],
      ["지속주 본훈련", 45, "45분"],
      ["쿨다운", 10, "10분"],
    ],
  );
  assert.equal(s.blocks[0].detail, "114~131 bpm · Z2");
  assert.equal(s.blocks[1].detail, "131~144 bpm · Z3 (75~82%)");
  assert.equal(s.blocks[1].paceLabel, "M 4'07\"~4'31\"/km");
  assert.equal(s.totalMinutes, 65);
  assert.equal(s.mainMinutes, 45);
  assert.equal(s.mainValue, "45분");
  assert.equal(s.mainLabelText, "지속주 본훈련");
});

test("M · 지속주 30/60분 토글 — 본훈련 시간이 그대로 바뀌고 총합은 +20분", () => {
  const s30 = buildMarathonSession({ hrMax: 175, minutes: 30 });
  assert.equal(s30.totalMinutes, 50);
  assert.equal(s30.mainMinutes, 30);
  assert.equal(s30.blocks[1].timeLabel, "30분");

  const s60 = buildMarathonSession({ hrMax: 175, minutes: 60 });
  assert.equal(s60.totalMinutes, 80);
  assert.equal(s60.mainMinutes, 60);
  assert.equal(s60.blocks[1].timeLabel, "60분");
  assert.equal(s60.blocks.reduce((a, b) => a + b.minutes, 0), 80);
});

test("T · 역치 — 기존 수치 무변경 + T 페이스 병기", () => {
  const s = buildThresholdSession({ hrMax: 175, sets: 3, paces: PACES });
  assert.equal(s.tab, "T");
  assert.equal(s.title, "Sub-Threshold 12분 × 3");
  assert.equal(s.totalMinutes, 65);
  assert.equal(s.mainMinutes, 36);
  assert.equal(s.mainValue, "36분");
  assert.equal(s.mainLabelText, "역치 본훈련");
  assert.ok(s.blocks.filter((b) => b.name.endsWith("세트")).every((b) => b.paceLabel === "T 3'58\"~4'09\"/km"));
  assert.equal(s.blocks.find((b) => b.name === "1세트").detail, "145~150 bpm");
  assert.equal(s.blocks[0].timeLabel, "15분");
  assert.ok(s.coachTips[0].includes("**12분 × 2세트**"));
});

test("I · 인터벌 기본 5세트 — 워밍업 15 + (3분+2분)×5 + 쿨다운 10 = 50분 / 본훈련 15분", () => {
  const s = buildIntervalSession({ hrMax: 175, paces: PACES });
  assert.equal(s.tab, "I");
  assert.equal(s.title, "VO₂max 인터벌 3분 × 5");
  assert.deepEqual(
    s.blocks.map((b) => [b.id, b.name, b.minutes, b.timeLabel]),
    [
      ["warmup", "워밍업", 15, "15분"],
      ["interval", "VO₂max 인터벌 3분 × 5", 15, "15분"],
      ["recover", "회복 조깅 2분 × 5", 10, "10분"],
      ["cooldown", "쿨다운", 10, "10분"],
    ],
  );
  assert.equal(s.blocks[0].detail, "114~131 bpm · Z2");
  assert.equal(s.blocks[1].detail, "166~175 bpm · 95~100% HRmax");
  assert.equal(s.blocks[1].paceLabel, "I 3'34\"~3'43\"/km");
  assert.ok(s.blocks[2].detail.includes("걷지 말고"));
  assert.equal(s.totalMinutes, 50);
  assert.equal(s.mainMinutes, 15);
  assert.equal(s.mainValue, "15분");
  assert.equal(s.mainCaption, "5×3분");
  assert.equal(s.mainLabelText, "고강도 본훈련");
});

test("I · 인터벌 4/6세트 토글 — 총합과 고강도 본훈련 시간 검증", () => {
  const s4 = buildIntervalSession({ hrMax: 175, sets: 4 });
  assert.equal(s4.totalMinutes, 45);
  assert.equal(s4.mainMinutes, 12);
  assert.equal(s4.mainValue, "12분");
  assert.equal(s4.blocks[1].name, "VO₂max 인터벌 3분 × 4");
  assert.equal(s4.blocks.reduce((a, b) => a + b.minutes, 0), 45);

  const s6 = buildIntervalSession({ hrMax: 175, sets: 6 });
  assert.equal(s6.totalMinutes, 55);
  assert.equal(s6.mainMinutes, 18);
  assert.equal(s6.mainCaption, "6×3분");
  assert.equal(s6.blocks.reduce((a, b) => a + b.minutes, 0), 55);
});

test("R · 스피드 기본 8세트 — 워밍업 15 + 질주 45초×8 + 완전 회복 90초×8 + 쿨다운 10 = 43분", () => {
  const s = buildRepetitionSession({ hrMax: 175, paces: PACES });
  assert.equal(s.tab, "R");
  assert.equal(s.title, "스피드 45초 × 8");
  assert.deepEqual(
    s.blocks.map((b) => [b.id, b.name, b.minutes, b.timeLabel]),
    [
      ["warmup", "워밍업", 15, "15분"],
      ["rep", "스피드 45초(약 200m) × 8", 6, "6분"],
      ["recover", "완전 회복 90초 × 8", 12, "12분"],
      ["cooldown", "쿨다운", 10, "10분"],
    ],
  );
  // 생리학 정확도: 질주 구간 안내에는 목표 bpm을 두지 않는다
  const rep = s.blocks[1];
  assert.ok(!rep.detail.includes("bpm"));
  assert.ok(rep.detail.includes("착지 자세"));
  assert.ok(rep.detail.includes("완전 회복"));
  assert.ok(rep.note.includes("심박"));
  assert.equal(rep.paceLabel, "R 3'05\"~3'26\"/km");
  assert.ok(s.banner.includes("페이스 · 착지 자세 · 완전 회복"));
  assert.equal(s.blocks[2].detail.includes("완전 회복"), true);
  assert.equal(s.totalMinutes, 43);
  assert.equal(s.mainMinutes, 6);
  assert.equal(s.mainSeconds, 360);
  assert.equal(s.mainValue, "6분");
  assert.equal(s.mainCaption, "8×45초 = 360초");
  assert.equal(s.mainLabelText, "스피드 본훈련");
});

test("R · 스피드 6/10세트 토글 — 스피드 본훈련 초/분 합계 검증", () => {
  const s6 = buildRepetitionSession({ hrMax: 175, sets: 6 });
  assert.equal(s6.totalMinutes, 38.5);
  assert.equal(s6.mainSeconds, 270);
  assert.equal(s6.mainValue, "4분 30초");
  assert.equal(s6.blocks[1].timeLabel, "4분 30초");
  assert.equal(s6.blocks.reduce((a, b) => a + b.minutes, 0), 38.5);

  const s10 = buildRepetitionSession({ hrMax: 175, sets: 10 });
  assert.equal(s10.totalMinutes, 47.5);
  assert.equal(s10.mainSeconds, 450);
  assert.equal(s10.mainValue, "7분 30초");
  assert.equal(s10.blocks[2].timeLabel, "15분");
  assert.equal(s10.blocks.reduce((a, b) => a + b.minutes, 0), 47.5);
});

test("5개 탭 모두 HRmax 를 바꾸면 심박 목표가 자동 스케일링된다", () => {
  const read = (tab, hrMax) =>
    buildSessionForTab(tab, { hrMax, value: getSessionTab(tab).defaultValue })
      .blocks.map((b) => b.detail)
      .join(" | ");
  for (const tab of ["E", "M", "T", "I", "R"]) {
    const a = read(tab, 175);
    const b = read(tab, 190);
    assert.notEqual(a, b, `${tab} HRmax 190 스케일링`);
  }
  assert.equal(buildEasySession({ hrMax: 190 }).blocks[1].detail, "105~143 bpm · Z1~Z2 (55~75%)");
  assert.equal(buildMarathonSession({ hrMax: 190 }).blocks[1].detail, "143~156 bpm · Z3 (75~82%)");
  assert.equal(buildIntervalSession({ hrMax: 190 }).blocks[1].detail, "181~190 bpm · 95~100% HRmax");
  assert.ok(buildRepetitionSession({ hrMax: 190 }).blocks[0].detail.startsWith("124~143 bpm"));
  assert.equal(buildThresholdSession({ hrMax: 190, sets: 3 }).blocks.find((b) => b.name === "1세트").detail, "157~163 bpm");
});

test("5개 탭 모두 카르보넨(%HRR) 토글을 반영한다", () => {
  const opt = { hrMax: 175, hrRest: 50, useKarvonen: true };
  assert.equal(buildEasySession(opt).blocks[1].detail, "119~144 bpm · Z1~Z2 (55~75%)");
  assert.equal(buildMarathonSession(opt).blocks[1].detail, "144~153 bpm · Z3 (75~82%)");
  assert.equal(buildIntervalSession(opt).blocks[1].detail, "169~175 bpm · 95~100% HRmax");
  assert.ok(buildRepetitionSession(opt).blocks[0].detail.startsWith("131~144 bpm"));
  assert.equal(buildThresholdSession({ ...opt, sets: 3 }).blocks.find((b) => b.name === "1세트").detail, "154~157 bpm");
  // 안정시 심박수 없이 토글만 켜면 %HRmax 그대로
  assert.equal(buildEasySession({ ...opt, hrRest: null }).blocks[1].detail, "96~131 bpm · Z1~Z2 (55~75%)");
});

test("buildSessionForTab 은 각 탭 빌더와 같은 결과를 낸다", () => {
  const base = { hrMax: 175, hrRest: 50, useKarvonen: false, paces: PACES };
  assert.deepEqual(buildSessionForTab("E", { ...base, value: 45 }), buildEasySession({ ...base, minutes: 45 }));
  assert.deepEqual(buildSessionForTab("M", { ...base, value: 45 }), buildMarathonSession({ ...base, minutes: 45 }));
  assert.deepEqual(buildSessionForTab("T", { ...base, value: 3 }), buildThresholdSession({ ...base, sets: 3 }));
  assert.deepEqual(buildSessionForTab("I", { ...base, value: 5 }), buildIntervalSession({ ...base, sets: 5 }));
  assert.deepEqual(buildSessionForTab("R", { ...base, value: 8 }), buildRepetitionSession({ ...base, sets: 8 }));
});

/* ───────────── 내 심박 설정 저장 · 가민 최고 심박 · 세션 복사 · 예상 기록 ───────────── */

test("심박 설정 localStorage 키는 회원 id 를 포함하고 계정별로 다르다", () => {
  const a = hrSettingsStorageKey("1170bb8e-4ce5-4e8e-b4c5-fd445d34779e");
  const b = hrSettingsStorageKey("b68c0b91-77dc-40af-9481-db131602aa4a");
  assert.ok(a && a.includes("onestep.training-lab.hr.v1") && a.includes("1170bb8e-4ce5-4e8e-b4c5-fd445d34779e"));
  assert.ok(b && b !== a);
  assert.equal(hrSettingsStorageKey(""), null);
  assert.equal(hrSettingsStorageKey(null), null);
});

test("심박 설정 저장 · 복원 — HRmax·HRrest·카르보넨이 왕복한다", () => {
  const raw = serializeHrSettings({ hrMax: 188, hrRestStr: "52", useKarvonen: true });
  assert.deepEqual(parseStoredHrSettings(raw), { hrMax: 188, hrRestStr: "52", useKarvonen: true });

  // 저장값 없음·깨진 JSON·hrMax 누락 → null (기본값 175 유지)
  assert.equal(parseStoredHrSettings(null), null);
  assert.equal(parseStoredHrSettings(""), null);
  assert.equal(parseStoredHrSettings("{not json"), null);
  assert.equal(parseStoredHrSettings(JSON.stringify({ hrRest: "50" })), null);

  // 범위 밖 HRmax 는 140~210 으로 클램프
  assert.equal(parseStoredHrSettings(JSON.stringify({ hrMax: 260, hrRest: "50" })).hrMax, HR_MAX_MAX);
  assert.equal(parseStoredHrSettings(JSON.stringify({ hrMax: 90 })).hrMax, HR_MAX_MIN);

  // 유효하지 않은 HRrest·카르보넨은 무시
  assert.deepEqual(parseStoredHrSettings(JSON.stringify({ hrMax: 175, hrRest: 150, useKarvonen: true })), {
    hrMax: 175,
    hrRestStr: "",
    useKarvonen: false,
  });
  assert.deepEqual(parseStoredHrSettings(JSON.stringify({ hrMax: 175, hrRest: "" , useKarvonen: true })), {
    hrMax: 175,
    hrRestStr: "",
    useKarvonen: false,
  });
});

test("가민 최고 심박 제안 — 140~210 범위 정수만 허용", () => {
  assert.equal(normalizeGarminMaxHr(199), 199);
  assert.equal(normalizeGarminMaxHr(HR_MAX_MIN), HR_MAX_MIN);
  assert.equal(normalizeGarminMaxHr(HR_MAX_MAX), HR_MAX_MAX);
  assert.equal(normalizeGarminMaxHr(139), null);
  assert.equal(normalizeGarminMaxHr(211), null);
  assert.equal(normalizeGarminMaxHr(null), null);
  assert.equal(normalizeGarminMaxHr(undefined), null);
  assert.equal(normalizeGarminMaxHr(Number.NaN), null);
});

test("세션 공유 텍스트 — T 역치 기본 세션(페이스·요약·코치 팁·출처 링크)", () => {
  const session = buildThresholdSession({ hrMax: 175, sets: 3, paces: PACES });
  const text = buildSessionShareText({ tab: "T", session, hrMax: 175 });
  assert.equal(
    text,
    [
      "[원스텝 트레이닝 랩] T · 역치 · Sub-Threshold 12분 × 3",
      "기준: HRmax 175 bpm",
      "",
      "• 워밍업 15분 (114~131 bpm)",
      "• 1세트 12분 (145~150 bpm · T 3'58\"~4'09\"/km)",
      "• 회복 조깅 2분 (편안한 강도)",
      "• 2세트 12분 (148~153 bpm · T 3'58\"~4'09\"/km)",
      "• 회복 조깅 2분 (편안한 강도)",
      "• 3세트 12분 (150~155 bpm · T 3'58\"~4'09\"/km)",
      "• 쿨다운 10분 (편안한 강도)",
      "",
      "총 65분 · 본훈련 36분",
      "코치 팁: 처음 시도할 때는 12분 × 2세트만 진행해도 충분해. 각 세트 초반에는 심박수가 늦게 올라오기 때문에 목표 심박수를 맞추려고 급격하게 속도를 높이면 안 돼.",
      "https://onesteptc.com/pace",
    ].join("\n"),
  );
  assert.ok(!text.includes("**"), "굵게 마크업은 빠진다");
  assert.ok(text.trim().endsWith("https://onesteptc.com/pace"));
});

test("세션 공유 텍스트 — 카르보넨 활성 시 안정시 심박 병기 + 탭·선택값 반영", () => {
  const easy = buildEasySession({ hrMax: 175, minutes: 30, paces: PACES });
  const text = buildSessionShareText({ tab: "E", session: easy, hrMax: 175, hrRest: 50, useKarvonen: true });
  assert.ok(text.startsWith("[원스텝 트레이닝 랩] E · 이지런 · 이지런 30분\n기준: HRmax 175 bpm + 안정시 50 bpm (카르보넨 %HRR)"));
  assert.ok(text.includes("• 워밍업 조깅 5분 (96~114 bpm · Z1)"));
  assert.ok(text.includes("• 이지런 20분 (96~131 bpm · Z1~Z2 (55~75%) · E 4'34\"~5'28\"/km)"));
  assert.ok(text.includes("총 30분 · 본훈련 20분"));

  // 안정시 값이 없으면 카르보넨 플래그가 켜져 있어도 %HRmax 기준 그대로
  const noRest = buildSessionShareText({ tab: "E", session: easy, hrMax: 175, hrRest: null, useKarvonen: true });
  assert.ok(noRest.includes("기준: HRmax 175 bpm\n"));
});

test("세션 공유 텍스트 — R 스피드(심박 아닌 페이스·자세 기준)도 그대로 담긴다", () => {
  const r = buildRepetitionSession({ hrMax: 175, sets: 6, paces: PACES });
  const text = buildSessionShareText({ tab: "R", session: r, hrMax: 175 });
  assert.ok(text.includes("스피드 45초 × 6"));
  assert.ok(text.includes("• 스피드 45초(약 200m) × 6 4분 30초 (R 페이스 · 착지 자세 · 완전 회복 기준 · R 3'05\"~3'26\"/km)"));
  assert.ok(text.includes("총 38분 30초 · 본훈련 4분 30초"));
});

test("plainCoachText 는 **굵게** 마크업과 연속 공백을 정리한다", () => {
  assert.equal(plainCoachText("**처음 5~10분**은  느리게"), "처음 5~10분은 느리게");
});

test("VDOT 54.6 예상 완주 기록 — 5K 18:29 · 10K 38:20 · 하프 1:24:48 · 풀 2:57:00", () => {
  const result = buildVdotResultFromVdot(54.6);
  assert.equal(result.vdotLabel, "54.6");
  assert.deepEqual(
    result.predictions.map((p) => [p.key, formatRaceTime(p.seconds)]),
    [
      ["5k", "18:29"],
      ["10k", "38:20"],
      ["half", "1:24:48"],
      ["full", "2:57:00"],
    ],
  );
  assert.equal(formatRaceTime(3600 + 2 * 60 + 5), "1:02:05");
});
