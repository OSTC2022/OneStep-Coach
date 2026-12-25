/**
 * 원스텝 트레이닝 랩(/pace) 투명 PNG 오버레이 스티커 — 순수 Canvas 2D 렌더러 (클라이언트 전용, React 무관)
 *
 *  · 1080×1920(인스타 스토리 9:16) 캔버스를 완전히 지우고(clearRect) 글자·막대·배지만 그린다 → 배경 α=0.
 *  · 사진 위에 얹는 스티커라서 사진·그라데이션 배경을 절대 칠하지 않는다.
 *  · 텍스트 테마(화이트/블랙) × 포인트 컬러(라임/블루/오렌지 · 기본 라임) × 템플릿 8종.
 *  · 타 브랜드 상표·로고·이름 없이 ONESTEP 워드마크만 찍는다.
 */

import {
  STICKER_BRAND,
  STICKER_HEIGHT,
  STICKER_NO_ROUTE_SUB,
  STICKER_NO_ROUTE_TITLE,
  STICKER_NO_SPLIT_SUB,
  STICKER_NO_SPLIT_TITLE,
  STICKER_SPLIT_MAX_ROWS,
  STICKER_WIDTH,
  buildStickerViewModel,
  computeSplitLayout,
  projectStickerRoute,
  stickerAccentById,
  stickerThemeById,
  type StickerAccentId,
  type StickerRunRecord,
  type StickerTemplateId,
  type StickerTextThemeId,
  type StickerViewModel,
} from "@/lib/run-sticker";

export type RunStickerRenderOptions = {
  template: StickerTemplateId;
  theme: StickerTextThemeId;
  accent: StickerAccentId;
  record: StickerRunRecord;
  /** 훈련 존 배지 계산용 최대심박수 (기본 175) */
  hrMax?: number | null;
};

type Ctx = CanvasRenderingContext2D;

type Draw = {
  ctx: Ctx;
  W: number;
  H: number;
  vm: StickerViewModel;
  body: string;
  fg: string;
  sub: string;
  shadow: string;
  panel: string;
  panelStroke: string;
  accent: string;
  onAccent: string;
  theme: StickerTextThemeId;
};

/* ── 저수준 헬퍼 ─────────────────────────────────────────────── */

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitSize(
  ctx: Ctx,
  text: string,
  weight: number,
  baseSize: number,
  family: string,
  maxWidth: number,
  minSize = 20,
): number {
  let size = baseSize;
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 4;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  ctx.restore();
  return size;
}

function tracked(ctx: Ctx, spacing: number, fn: () => void): void {
  const c = ctx as Ctx & { letterSpacing?: string };
  const prev = c.letterSpacing;
  c.letterSpacing = `${spacing}px`;
  try {
    fn();
  } finally {
    c.letterSpacing = prev ?? "0px";
  }
}

const bodyFontCache = new WeakMap<Ctx, string>();
function getBodyFont(ctx: Ctx): string {
  const cached = bodyFontCache.get(ctx);
  if (cached) return cached;
  let fam = "sans-serif";
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    fam = getComputedStyle(document.body).fontFamily || "sans-serif";
  }
  bodyFontCache.set(ctx, fam);
  return fam;
}

type TextOpts = {
  font: string;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  spacing?: number;
  shadow?: boolean;
};

/** 테마 그림자(어두운 사진=검정, 밝은 사진=흰색)가 붙은 글자 — 폭을 돌려준다 */
function drawText(d: Draw, text: string, x: number, y: number, opts: TextOpts): number {
  const { ctx } = d;
  ctx.save();
  ctx.font = opts.font;
  ctx.textAlign = opts.align ?? "center";
  ctx.textBaseline = opts.baseline ?? "alphabetic";
  ctx.fillStyle = opts.color ?? d.fg;
  if (opts.shadow !== false) {
    ctx.shadowColor = d.shadow;
    ctx.shadowBlur = d.theme === "white" ? 22 : 16;
    ctx.shadowOffsetY = d.theme === "white" ? 5 : 0;
  }
  let width = 0;
  if (opts.spacing) {
    tracked(ctx, opts.spacing, () => {
      ctx.fillText(text, x, y);
      width = ctx.measureText(text).width;
    });
  } else {
    ctx.fillText(text, x, y);
    width = ctx.measureText(text).width;
  }
  ctx.restore();
  return width;
}

function fillBar(d: Draw, x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
  const { ctx } = d;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function fillCircle(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawPill(
  d: Draw,
  text: string,
  cx: number,
  cy: number,
  opts: { font: string; fill: string; color: string; h?: number; padX?: number; stroke?: string },
): number {
  const { ctx } = d;
  const h = opts.h ?? 58;
  const padX = opts.padX ?? 30;
  ctx.save();
  ctx.font = opts.font;
  const textW = ctx.measureText(text).width;
  ctx.restore();
  const w = Math.min(d.W - 80, textW + padX * 2);
  ctx.save();
  roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = opts.fill;
  ctx.fill();
  if (opts.stroke) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = opts.stroke;
    ctx.stroke();
  }
  ctx.font = opts.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = opts.color;
  ctx.fillText(text, cx, cy + 2);
  ctx.restore();
  return w;
}

function drawBrand(d: Draw, y: number, opts?: { x?: number; align?: CanvasTextAlign; color?: string; size?: number }): void {
  drawText(d, STICKER_BRAND, opts?.x ?? d.W / 2, y, {
    font: `800 ${opts?.size ?? 34}px ${d.body}`,
    color: opts?.color ?? d.sub,
    align: opts?.align ?? "center",
    spacing: 12,
  });
}

/** 초대형 거리 숫자 + km 단위 — 한 줄 가운데 정렬, 폭에 맞춰 자동 축소 */
function drawDistanceHero(d: Draw, baseline: number, baseSize: number, unitSize: number, maxWidth: number): void {
  const { ctx } = d;
  const value = d.vm.distance;
  const unit = "km";
  ctx.save();
  ctx.font = `800 ${unitSize}px ${d.body}`;
  const unitW = ctx.measureText(unit).width;
  ctx.restore();
  const gap = Math.round(unitSize * 0.28);
  const size = fitSize(ctx, value, 900, baseSize, d.body, maxWidth - unitW - gap, 56);
  ctx.save();
  ctx.font = `900 ${size}px ${d.body}`;
  const valueW = ctx.measureText(value).width;
  ctx.restore();
  const total = valueW + gap + unitW;
  const startX = d.W / 2 - total / 2;
  drawText(d, value, startX, baseline, { font: `900 ${size}px ${d.body}`, align: "left" });
  drawText(d, unit, startX + valueW + gap, baseline, { font: `800 ${unitSize}px ${d.body}`, align: "left" });
}

/* ── 템플릿 1: 기본 세로형 ─────────────────────────────────── */

function drawVertical(d: Draw): void {
  const cx = d.W / 2;
  drawText(d, `${d.vm.dateDot} · ${d.vm.activityLabel}`, cx, 744, {
    font: `800 30px ${d.body}`,
    color: d.sub,
    spacing: 2,
  });
  drawDistanceHero(d, 1000, 250, 64, 900);
  fillBar(d, cx - 60, 1034, 120, 12, d.accent);

  drawText(d, "페이스", cx - 192, 1128, { font: `700 26px ${d.body}`, color: d.sub, spacing: 3 });
  drawText(d, d.vm.paceText, cx - 192, 1196, { font: `900 52px ${d.body}` });
  drawText(d, "시간", cx + 192, 1128, { font: `700 26px ${d.body}`, color: d.sub, spacing: 3 });
  drawText(d, d.vm.clock, cx + 192, 1196, { font: `900 52px ${d.body}` });

  drawBrand(d, 1500);
}

/* ── 템플릿 2: 미니멀 하단 바 ──────────────────────────────── */

function drawMinimalBar(d: Draw): void {
  const { ctx } = d;
  const x = 54;
  const y = 1528;
  const w = 972;
  const h = 120;
  ctx.save();
  ctx.shadowColor = d.theme === "white" ? "rgba(2,6,23,0.35)" : "rgba(2,6,23,0.18)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = d.panel;
  ctx.fill();
  ctx.restore();

  fillCircle(ctx, x + 58, y + h / 2, 11, d.accent);

  const main = `${d.vm.distanceText} · ${d.vm.pace} · ${d.vm.clock}`;
  const brandLeft = x + w - 46 - 176;
  const maxMainW = Math.max(200, brandLeft - (x + 88) - 18);
  const size = fitSize(ctx, main, 900, 40, d.body, maxMainW, 22);
  drawText(d, main, x + 88, y + h / 2 + 1, {
    font: `900 ${size}px ${d.body}`,
    align: "left",
    baseline: "middle",
    shadow: false,
  });
  drawText(d, STICKER_BRAND, x + w - 46, y + h / 2 + 1, {
    font: `800 22px ${d.body}`,
    color: d.sub,
    align: "right",
    baseline: "middle",
    spacing: 5,
    shadow: false,
  });
}

/* ── 템플릿 3: 큰 숫자 히어로 ──────────────────────────────── */

function drawHeroNumber(d: Draw): void {
  const cx = d.W / 2;
  drawText(d, d.vm.dateDot, cx, 620, { font: `800 32px ${d.body}`, color: d.sub, spacing: 4 });
  drawDistanceHero(d, 1040, 420, 96, 940);
  fillBar(d, cx - 80, 1082, 160, 14, d.accent);
  drawText(d, `페이스 ${d.vm.paceText} · ${d.vm.clock}`, cx, 1190, { font: `800 46px ${d.body}` });
  drawText(d, d.vm.activityLabel, cx, 1256, { font: `700 30px ${d.body}`, color: d.sub, spacing: 2 });
  drawBrand(d, 1500);
}

/* ── 템플릿 4: 심박 · 강도 포함 ─────────────────────────────── */

function drawWithHr(d: Draw): void {
  const cx = d.W / 2;
  drawText(d, `${d.vm.dateDot} · ${d.vm.activityLabel}`, cx, 620, {
    font: `800 30px ${d.body}`,
    color: d.sub,
    spacing: 2,
  });
  drawDistanceHero(d, 872, 220, 60, 900);
  fillBar(d, cx - 54, 906, 108, 12, d.accent);

  drawText(d, "페이스", cx - 192, 996, { font: `700 26px ${d.body}`, color: d.sub, spacing: 3 });
  drawText(d, d.vm.paceText, cx - 192, 1062, { font: `900 52px ${d.body}` });
  drawText(d, "시간", cx + 192, 996, { font: `700 26px ${d.body}`, color: d.sub, spacing: 3 });
  drawText(d, d.vm.clock, cx + 192, 1062, { font: `900 52px ${d.body}` });

  if (d.vm.zone && d.vm.avgHrText) {
    drawPill(d, `${d.vm.zone.label} · ${d.vm.zone.percent}%`, cx, 1176, {
      font: `800 30px ${d.body}`,
      fill: d.accent,
      color: d.onAccent,
      h: 62,
      padX: 34,
    });
    const hrLine = d.vm.maxHrText
      ? `평균 심박 ${d.vm.avgHrText} · ${d.vm.maxHrText}`
      : `평균 심박 ${d.vm.avgHrText}`;
    drawText(d, hrLine, cx, 1256, { font: `800 34px ${d.body}` });
  } else {
    drawPill(d, "이 기록엔 심박 데이터가 없어요", cx, 1196, {
      font: `800 30px ${d.body}`,
      fill: d.panel,
      color: d.fg,
      h: 62,
      padX: 34,
      stroke: d.panelStroke,
    });
  }
  drawBrand(d, 1500);
}

/* ── 템플릿 5: 날짜 · 타입 기록 카드 ──────────────────────── */

function drawRecordCard(d: Draw): void {
  const { ctx } = d;
  const x = 84;
  const y = 556;
  const w = 912;
  const h = 760;
  const r = 56;

  ctx.save();
  ctx.shadowColor = d.theme === "white" ? "rgba(2,6,23,0.35)" : "rgba(2,6,23,0.18)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = d.panel;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.lineWidth = 3;
  ctx.strokeStyle = d.panelStroke;
  ctx.stroke();
  ctx.restore();

  const pad = 58;

  // 큰 날짜 12.22 + 요일
  const dateSize = 96;
  drawText(d, d.vm.monthDay, x + pad, y + 152, {
    font: `900 ${dateSize}px ${d.body}`,
    align: "left",
    shadow: false,
  });
  ctx.save();
  ctx.font = `900 ${dateSize}px ${d.body}`;
  const dateW = ctx.measureText(d.vm.monthDay).width;
  ctx.restore();
  drawText(d, d.vm.weekdayKo, x + pad + dateW + 22, y + 144, {
    font: `800 40px ${d.body}`,
    color: d.sub,
    align: "left",
    shadow: false,
  });

  // 활동 유형 배지 (러닝/트레드밀)
  const pillFont = `800 28px ${d.body}`;
  ctx.save();
  ctx.font = pillFont;
  const pillW = Math.min(430, ctx.measureText(d.vm.activityLabel).width + 52);
  ctx.restore();
  drawPill(d, d.vm.activityLabel, x + w - pad - pillW / 2, y + 98, {
    font: pillFont,
    fill: d.accent,
    color: d.onAccent,
    h: 52,
    padX: 26,
  });

  // 구분선
  ctx.save();
  ctx.strokeStyle = d.panelStroke;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(x + pad, y + 230);
  ctx.lineTo(x + w - pad, y + 230);
  ctx.stroke();
  ctx.restore();

  // 핵심 수치 3칸
  const cols: { label: string; value: string; dx: number; maxW: number }[] = [
    { label: "거리", value: d.vm.distanceText, dx: 0, maxW: 270 },
    { label: "페이스", value: d.vm.paceText, dx: 292, maxW: 250 },
    { label: "시간", value: d.vm.clock, dx: 566, maxW: 230 },
  ];
  for (const c of cols) {
    drawText(d, c.label, x + pad + c.dx, y + 320, {
      font: `700 26px ${d.body}`,
      color: d.sub,
      align: "left",
      spacing: 2,
      shadow: false,
    });
    const size = fitSize(ctx, c.value, 900, 52, d.body, c.maxW, 26);
    drawText(d, c.value, x + pad + c.dx, y + 396, {
      font: `900 ${size}px ${d.body}`,
      align: "left",
      shadow: false,
    });
  }

  if (d.vm.hasHr && d.vm.avgHrText) {
    const hrLine = d.vm.maxHrText
      ? `평균 심박 ${d.vm.avgHrText} · ${d.vm.maxHrText}`
      : `평균 심박 ${d.vm.avgHrText}`;
    drawText(d, hrLine, x + pad, y + 506, {
      font: `800 30px ${d.body}`,
      color: d.sub,
      align: "left",
      shadow: false,
    });
  }

  drawBrand(d, y + h - 54, { x: x + w - pad, align: "right", size: 26, color: d.sub });
}

/* ── 템플릿 6·7: KM Splits · 랩타임 스플릿 ─────────────────── */

function drawSplits(d: Draw, kind: "km" | "lap"): void {
  const { ctx } = d;
  const cx = d.W / 2;
  const splits = kind === "km" ? d.vm.kmSplits : d.vm.lapSplits;
  const title = kind === "km" ? "KM SPLITS" : "LAP SPLITS";

  drawText(d, title, cx, 300, { font: `900 48px ${d.body}`, spacing: 10 });
  fillBar(d, cx - 70, 330, 140, 10, d.accent);
  const sub =
    kind === "km"
      ? `${d.vm.distanceText} · ${d.vm.dateShort} · ${d.vm.activityLabel}`
      : `${splits.length > 0 ? `${splits.length}랩` : "랩"} · ${d.vm.distanceText} · ${d.vm.dateShort}`;
  drawText(d, sub, cx, 400, { font: `800 30px ${d.body}`, color: d.sub, spacing: 1 });

  if (splits.length === 0) {
    // 데이터가 없으면 가짜 숫자를 만들지 않는다 — 안내 상태만 깔끔하게
    const bx = 120;
    const by = 760;
    const bw = 840;
    const bh = 360;
    ctx.save();
    roundRectPath(ctx, bx, by, bw, bh, 44);
    ctx.fillStyle = d.panel;
    ctx.fill();
    ctx.setLineDash([16, 12]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = d.panelStroke;
    ctx.stroke();
    ctx.restore();
    fillBar(d, cx - 36, by + 74, 72, 10, d.accent);

    const fit1 = fitSize(ctx, STICKER_NO_SPLIT_TITLE, 800, 40, d.body, bw - 90, 24);
    drawText(d, STICKER_NO_SPLIT_TITLE, cx, by + 172, { font: `800 ${fit1}px ${d.body}`, shadow: false });
    const fit2 = fitSize(ctx, STICKER_NO_SPLIT_SUB, 700, 28, d.body, bw - 90, 18);
    drawText(d, STICKER_NO_SPLIT_SUB, cx, by + 238, { font: `700 ${fit2}px ${d.body}`, color: d.sub, shadow: false });
    drawBrand(d, 1500);
    return;
  }

  const shown = splits.length > STICKER_SPLIT_MAX_ROWS ? splits.slice(0, STICKER_SPLIT_MAX_ROWS) : splits;
  // 막대 간격을 좁혀(행 피치 ≈33% 축소) 블록 전체를 제목과 로고 사이 세로 중앙에 모은다
  const hasOverflow = splits.length > STICKER_SPLIT_MAX_ROWS;
  const layout = computeSplitLayout(shown.length, { hasOverflow });
  const { rowH, barH, labelSize, paceSize, startY, overflowNoteY } = layout;
  const barX = 236;
  const barMaxW = 584; // 236 → 820
  const trackColor = d.theme === "white" ? "#FFFFFF" : "#0A0F14";

  shown.forEach((s, i) => {
    const cy = startY + i * rowH + rowH / 2;
    const isPartial = s.isPartial;
    // 행 라벨 (1 · 1랩)
    drawText(d, s.label, barX - 34, cy + 2, {
      font: `800 ${labelSize}px ${d.body}`,
      color: isPartial ? d.sub : d.fg,
      align: "right",
      baseline: "middle",
    });
    // 트랙 + 막대
    fillBar(d, barX, cy - barH / 2, barMaxW, barH, trackColor, d.theme === "white" ? 0.16 : 0.12);
    fillBar(d, barX, cy - barH / 2, Math.max(barH, (barMaxW * s.barPct) / 100), barH, d.accent, isPartial ? 0.62 : 1);
    // 페이스
    const paceStr = isPartial ? `${s.paceLabel} · ${s.distanceKm}km` : s.paceLabel;
    drawText(d, paceStr, 1012, cy + 2, {
      font: `800 ${paceSize}px ${d.body}`,
      color: isPartial ? d.sub : d.fg,
      align: "right",
      baseline: "middle",
    });
  });

  if (hasOverflow && overflowNoteY != null) {
    drawText(d, `… 외 ${splits.length - STICKER_SPLIT_MAX_ROWS}랩`, cx, overflowNoteY, {
      font: `700 26px ${d.body}`,
      color: d.sub,
    });
  }
  drawBrand(d, 1672);
}

/* ── 템플릿 8: GPS 코스 라인 (지도 없이 코스 선만 투명하게) ── */

function drawEmptyNotice(d: Draw, title: string, sub: string): void {
  const { ctx } = d;
  const cx = d.W / 2;
  const bx = 120;
  const by = 760;
  const bw = 840;
  const bh = 360;
  ctx.save();
  roundRectPath(ctx, bx, by, bw, bh, 44);
  ctx.fillStyle = d.panel;
  ctx.fill();
  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = d.panelStroke;
  ctx.stroke();
  ctx.restore();
  fillBar(d, cx - 36, by + 74, 72, 10, d.accent);

  const fit1 = fitSize(ctx, title, 800, 40, d.body, bw - 90, 24);
  drawText(d, title, cx, by + 172, { font: `800 ${fit1}px ${d.body}`, shadow: false });
  const fit2 = fitSize(ctx, sub, 700, 28, d.body, bw - 90, 18);
  drawText(d, sub, cx, by + 238, { font: `700 ${fit2}px ${d.body}`, color: d.sub, shadow: false });
}

function drawRoute(d: Draw): void {
  const { ctx } = d;
  const cx = d.W / 2;

  drawText(d, "GPS COURSE", cx, 300, { font: `900 48px ${d.body}`, spacing: 10 });
  fillBar(d, cx - 70, 330, 140, 10, d.accent);
  drawText(d, `${d.vm.distanceText} · ${d.vm.paceText} · ${d.vm.dateShort}`, cx, 400, {
    font: `800 30px ${d.body}`,
    color: d.sub,
    spacing: 1,
  });

  if (!d.vm.hasRoutePoints) {
    // GPS 좌표가 없는 기록(트레드밀 등) — 가짜 코스를 그리지 않고 안내만
    drawEmptyNotice(d, STICKER_NO_ROUTE_TITLE, STICKER_NO_ROUTE_SUB);
    drawBrand(d, 1672);
    return;
  }

  const projected = projectStickerRoute(d.vm.routePoints, {
    x: 150,
    y: 500,
    width: 780,
    height: 1020,
  });
  if (projected.length < 2) {
    drawEmptyNotice(d, STICKER_NO_ROUTE_TITLE, STICKER_NO_ROUTE_SUB);
    drawBrand(d, 1672);
    return;
  }

  const tracePath = () => {
    ctx.beginPath();
    projected.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  };

  // ① 넓고 부드러운 외곽 글로우
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = d.accent;
  ctx.lineWidth = 34;
  ctx.shadowColor = d.accent;
  ctx.shadowBlur = 48;
  tracePath();
  ctx.stroke();
  ctx.restore();

  // ② 사진 밝기에 맞춘 얇은 대비 그림자 (화이트 테마=검정, 블랙 테마=흰색)
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.globalAlpha = d.theme === "white" ? 0.38 : 0.5;
  ctx.strokeStyle = d.theme === "white" ? "rgba(2,6,23,0.9)" : "rgba(255,255,255,0.95)";
  ctx.lineWidth = 24;
  tracePath();
  ctx.stroke();
  ctx.restore();

  // ③ 코스 본선 — 라운드 조인·캡 + 은은한 글로우
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = d.accent;
  ctx.lineWidth = 14;
  ctx.shadowColor = d.accent;
  ctx.shadowBlur = 20;
  tracePath();
  ctx.stroke();
  ctx.restore();

  const start = projected[0];
  const end = projected[projected.length - 1];

  // ④ 출발점 — 속이 빈 원 (안을 투명하게 뚫고 링만)
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(start.x, start.y, 20, 0, Math.PI * 2);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(start.x, start.y, 20, 0, Math.PI * 2);
  ctx.lineWidth = 9;
  ctx.strokeStyle = d.fg;
  ctx.shadowColor = d.accent;
  ctx.shadowBlur = 22;
  ctx.stroke();
  ctx.restore();
  // 링 그림자가 원 안쪽을 채우지 않도록 가운데를 한 번 더 투명하게 뚫는다
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(start.x, start.y, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.restore();

  // ⑤ 도착점 — 포인트 컬러 채운 원 + 테마 테두리
  ctx.save();
  ctx.beginPath();
  ctx.arc(end.x, end.y, 20, 0, Math.PI * 2);
  ctx.fillStyle = d.accent;
  ctx.shadowColor = d.accent;
  ctx.shadowBlur = 28;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 7;
  ctx.strokeStyle = d.fg;
  ctx.stroke();
  ctx.restore();

  drawBrand(d, 1672);
}

/* ── 메인 렌더 ─────────────────────────────────────────────── */

export function renderRunSticker(canvas: HTMLCanvasElement, options: RunStickerRenderOptions): void {
  const W = STICKER_WIDTH;
  const H = STICKER_HEIGHT;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const theme = stickerThemeById(options.theme);
  const accent = stickerAccentById(options.accent);
  const vm = buildStickerViewModel(options.record, { hrMax: options.hrMax ?? 175 });
  const d: Draw = {
    ctx,
    W,
    H,
    vm,
    body: getBodyFont(ctx),
    fg: theme.color,
    sub: theme.subColor,
    shadow: theme.shadow,
    panel: theme.panel,
    panelStroke: theme.panelStroke,
    accent: accent.color,
    onAccent: accent.onColor,
    theme: options.theme,
  };

  switch (options.template) {
    case "vertical":
      drawVertical(d);
      break;
    case "minimalBar":
      drawMinimalBar(d);
      break;
    case "heroNumber":
      drawHeroNumber(d);
      break;
    case "withHr":
      drawWithHr(d);
      break;
    case "recordCard":
      drawRecordCard(d);
      break;
    case "kmSplits":
      drawSplits(d, "km");
      break;
    case "lapSplits":
      drawSplits(d, "lap");
      break;
    case "route":
      drawRoute(d);
      break;
    default:
      drawVertical(d);
      break;
  }
  ctx.restore();
}

export function canvasToStickerPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG 생성에 실패했습니다."));
    }, "image/png");
  });
}
