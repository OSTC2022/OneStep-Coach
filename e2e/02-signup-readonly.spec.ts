import { expect, test } from "@playwright/test";

import {
  createWriteTracker,
  expectNoHorizontalOverflow,
  expectNoPageIssues,
  trackPageIssues,
} from "./helpers";

/**
 * 2단계 QA — ② 회원가입 탭(무반응 금지 · 실DB 보호) 390×844 모바일 E2E
 *
 *  · 회원가입 탭 전환 → 폼·크루원 안내 카드·필수항목 렌더 확인
 *  · 빈 폼 그대로 [가입 신청] 클릭: 브라우저 HTML 검증(required)으로 제출이 막히고
 *    네트워크 쓰기 요청·가입 API 호출이 0건이어야 한다.
 *  · 실DB·문자·메일 보호: 쓰기 API 는 네트워크 단에서 차단하고, 호출 0건임을 검증한다.
 */

test.describe("회원가입 탭 읽기 전용 검증 (390×844)", () => {
  test("회원가입 탭 전환 → 폼 렌더 · 빈 폼 제출은 브라우저 검증으로 차단(쓰기 요청 0건)", async ({
    page,
  }) => {
    const issues = trackPageIssues(page);
    const tracker = createWriteTracker(page);
    await tracker.install();

    const res = await page.goto("/auth/login", { waitUntil: "networkidle" });
    expect(res?.status(), "/auth/login HTTP 200").toBe(200);

    // ① 회원가입 탭 전환
    const signupTab = page.getByRole("tab", { name: "회원가입" });
    await signupTab.click();
    await expect(signupTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "로그인" })).toHaveAttribute("aria-selected", "false");

    // ② 일반 러너(크루원) 안내 카드 + 센터 회원 가입 폼
    await expect(page.getByText("원스텝 트레이닝 센터 회원 전용이에요")).toBeVisible();
    await expect(page.getByRole("link", { name: "체험·상담 신청" })).toBeVisible();
    await expect(page.getByText("센터 회원 가입")).toBeVisible();

    const fullName = page.locator("#full_name");
    const email = page.locator("#signup-email");
    const password = page.locator("#signup-password");
    const passwordConfirm = page.locator("#password_confirm");
    await expect(fullName).toBeVisible();
    await expect(email).toBeVisible();
    await expect(password).toBeVisible();
    await expect(passwordConfirm).toBeVisible();
    await expect(page.getByText("가입 후 관리자 승인이 있어야 로그인할 수 있습니다.")).toBeVisible();

    // 필수 항목(required)이 브라우저 기본 검증으로 걸려 있다
    await expect(fullName).toHaveAttribute("required", "");
    await expect(email).toHaveAttribute("required", "");
    await expect(password).toHaveAttribute("required", "");
    const formValid = await page
      .locator("form")
      .filter({ has: fullName })
      .evaluate((el) => (el as HTMLFormElement).checkValidity());
    expect(formValid, "빈 회원가입 폼은 브라우저 검증에 걸려야 함").toBe(false);

    // ③ 빈 폼 그대로 [가입 신청] 클릭 → 브라우저 검증이 먼저 막는다 (submit 이벤트·fetch 없음)
    await page.getByRole("button", { name: "가입 신청" }).click();

    // ④ 무반응 금지 + 실DB 보호: 페이지 이동 없음, 쓰기 요청·가입 API 호출 0건
    expect(tracker.writes, "빈 폼 제출 시 네트워크 쓰기 요청 0건").toEqual([]);
    expect(tracker.blockedWrites, "가입/쓰기 API 호출 0건").toEqual([]);
    expect(new URL(page.url()).pathname, "페이지 이동 없음").toBe("/auth/login");
    await expect(fullName).toBeVisible();

    await expectNoHorizontalOverflow(page, "회원가입 탭");
    expectNoPageIssues(issues, "회원가입 탭");
  });
});
