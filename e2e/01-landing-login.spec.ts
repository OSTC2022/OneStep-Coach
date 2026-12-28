import { expect, test } from "@playwright/test";

import { expectNoHorizontalOverflow, expectNoPageIssues, trackPageIssues } from "./helpers";

/**
 * 2단계 QA — ① 공식 랜딩(/) · 로그인(/auth/login) 390×844 모바일 렌더링 검증
 *  · 읽기 전용: 어떤 쓰기 API 도 호출하지 않는다.
 */

test.describe("랜딩 · 로그인 페이지 (390×844)", () => {
  test("공식 랜딩 / — 히어로 헤드라인·회원 로그인 링크가 정상 렌더링되고 콘솔·런타임 에러 0, 가로 넘침 0", async ({
    page,
  }) => {
    const issues = trackPageIssues(page);

    const res = await page.goto("/", { waitUntil: "networkidle" });
    expect(res?.status(), "랜딩 HTTP 200").toBe(200);

    // 히어로 헤드라인(BUILT TO RUN. / TRAINED TO GROW.) · 상단 계정 링크 · 대표 CTA
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("h1")).toContainText("BUILT TO RUN");
    await expect(page.locator("h1")).toContainText("TRAINED TO GROW");
    await expect(page.getByRole("link", { name: "회원 로그인" }).first()).toBeVisible();
    await expect(page.getByText("ONE STEP TRAINING CENTER").first()).toBeVisible();

    await expectNoHorizontalOverflow(page, "랜딩 /");
    expectNoPageIssues(issues, "랜딩 /");
  });

  test("/auth/login — 로그인 탭·로그인 폼·공식 홈 링크가 렌더링되고 에러 0, 가로 넘침 0", async ({
    page,
  }) => {
    const issues = trackPageIssues(page);

    const res = await page.goto("/auth/login", { waitUntil: "networkidle" });
    expect(res?.status(), "/auth/login HTTP 200").toBe(200);

    // 탭(로그인 활성 / 회원가입 비활성) · 로그인 폼 · 공식 홈 링크
    const loginTab = page.getByRole("tab", { name: "로그인" });
    const signupTab = page.getByRole("tab", { name: "회원가입" });
    await expect(loginTab).toHaveAttribute("aria-selected", "true");
    await expect(signupTab).toHaveAttribute("aria-selected", "false");

    await expect(page.locator("#login-email")).toBeVisible();
    await expect(page.locator("#login-password")).toBeVisible();
    await expect(page.locator('form button[type="submit"]')).toContainText("로그인");
    await expect(page.getByText("이메일 또는 로그인 ID")).toBeVisible();
    await expect(page.getByText("비밀번호를 잊으셨나요?")).toBeVisible();
    await expect(page.getByRole("link", { name: "공식 홈페이지 보기" })).toBeVisible();
    await expect(page.getByText("원스텝 트레이닝 센터").first()).toBeVisible();

    await expectNoHorizontalOverflow(page, "/auth/login");
    expectNoPageIssues(issues, "/auth/login");
  });
});
