import { defineConfig } from "@playwright/test";

/**
 * 원스텝 2단계 QA — Playwright 모바일(390×844) E2E
 *  · CI(GitHub Actions e2e-mobile 잡)에서는 `npm run build` 후 webServer 가 `npm run start` 로 로컬 프로덕션 서버를 띄운다.
 *  · 외부 Supabase 키 없이(더미 공개 env) 동작해야 하며, 테스트는 읽기 전용/클라이언트 검증만 수행한다.
 *    (회원가입·예약·문자·메일 발송 등 실DB 쓰기 API 는 절대 호출하지 않는다 — 네트워크 단에서 차단·기록)
 *  · 이미 떠 있는 서버를 대상으로 돌릴 때는 E2E_BASE_URL 을 지정하면 webServer 를 건너뛴다.
 *    로컬 샌드박스처럼 프로덕션 빌드가 불가능한 환경에서는 E2E_SERVER_COMMAND 로 개발 서버를 띄워 검증할 수 있다.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = (process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const useExternalServer = Boolean(process.env.E2E_BASE_URL);
const isCI = Boolean(process.env.CI);
const SERVER_COMMAND = process.env.E2E_SERVER_COMMAND ?? `npm run start -- -p ${PORT}`;

const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]]
    : [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    viewport: MOBILE_VIEWPORT,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [{ name: "mobile-chromium-390x844" }],
  webServer: useExternalServer
    ? undefined
    : {
        command: SERVER_COMMAND,
        // 가민 웹훅 GET 헬스체크 — 로그인·DB 없이 200 을 돌려주는 공개 라우트
        url: `${BASE_URL}/api/garmin/webhook`,
        reuseExistingServer: !isCI,
        timeout: 120_000,
        stdout: "pipe",
        stderr: "pipe",
      },
});
