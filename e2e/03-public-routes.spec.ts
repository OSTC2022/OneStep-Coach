import { expect, test } from "@playwright/test";

import { expectNoHorizontalOverflow, expectNoPageIssues, trackPageIssues } from "./helpers";

/**
 * 2단계 QA — ③ 가민 웹훅 GET 헬스체크 · 공개 페이지(/apply, /pace, /privacy, /gear, /carb-calculator, /guides) 390×844 읽기 전용 점검
 *  · 실DB 없이(더미 env) 비로그인 화면이 200 으로 정상 렌더링돼야 하고, 가로 넘침·콘솔 에러가 없어야 한다.
 */

test.describe("공개 API · 공개 라우트 (390×844)", () => {
  test("/api/garmin/webhook GET — 200 · ok:true · service:garmin-webhook 헬스체크", async ({
    request,
  }) => {
    const res = await request.get("/api/garmin/webhook");
    expect(res.status(), "/api/garmin/webhook HTTP 200").toBe(200);
    const json = (await res.json()) as { ok?: boolean; service?: string };
    expect(json.ok, "ok:true").toBe(true);
    expect(json.service, "service:garmin-webhook").toBe("garmin-webhook");
  });

  const PUBLIC_ROUTES: Array<{ path: string; heading: string }> = [
    { path: "/apply", heading: "수강 및 체험 신청" },
    { path: "/pace", heading: "트레이닝 랩" },
    { path: "/privacy", heading: "Privacy Policy" },
    { path: "/gear", heading: "코치 추천 러닝 필수템" },
    { path: "/carb-calculator", heading: "체중관리" },
    { path: "/guides", heading: "트레이닝 가이드" },
    { path: "/guides/onestep-training-center-guide", heading: "원스텝 트레이닝 센터" },
  ];

  for (const route of PUBLIC_ROUTES) {
    test(`공개 라우트 ${route.path} — 200 · 헤딩 정상 렌더 · 콘솔/런타임 에러 0 · 가로 넘침 0`, async ({
      page,
    }) => {
      const issues = trackPageIssues(page);

      const res = await page.goto(route.path, { waitUntil: "networkidle" });
      expect(res?.status(), `${route.path} HTTP 200`).toBe(200);

      await expect(page.locator("h1, h2").first()).toBeVisible();
      await expect(page.locator("h1, h2").filter({ hasText: route.heading }).first()).toBeVisible();

      // 390px 가로 넘침 0 + 콘솔/런타임/네트워크 에러 0
      await expectNoHorizontalOverflow(page, route.path);
      expectNoPageIssues(issues, route.path);
    });
  }
});
