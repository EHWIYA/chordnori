import { defineConfig, devices } from '@playwright/test';

/**
 * Learn·Studio e2e. 빌드 결과(api dist, vite preview)를 실제 PostgreSQL과 함께 띄운다: pnpm e2e
 * DB: E2E_DATABASE_URL (기본은 pnpm db:up의 chordnori_e2e). global-setup이 비우고 샘플·관리자를 넣는다.
 */
export const E2E_DB =
  process.env.E2E_DATABASE_URL ??
  'postgresql://chordnori:chordnori-local@127.0.0.1:55432/chordnori_e2e';
export const E2E_ADMIN = { email: 'admin@example.test', password: 'e2e-admin-pass-1' };
const API = 'http://127.0.0.1:4310';
const WEB = 'http://127.0.0.1:4173';
export const STUDIO = 'http://127.0.0.1:4174';

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [
    { name: 'desktop', testMatch: /(guest|member)-flow|a11y/u, use: desktop },
    {
      name: 'mobile',
      testMatch: /(guest|member)-flow|a11y/u,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
    // 강의 목록을 바꾸므로 Learn 흐름이 끝난 뒤에 돈다
    { name: 'studio', testMatch: /studio-/u, dependencies: ['desktop', 'mobile'], use: desktop },
  ],
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      url: `${API}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        PORT: '4310',
        HOST: '127.0.0.1',
        DATABASE_URL: E2E_DB,
        JWT_SECRET: 'e2e-only-secret-0123456789abcdef0123456789',
        COOKIE_SECURE: 'false',
        AUTH_RATE_LIMIT: '1000',
        GRADE_RATE_LIMIT: '1000',
        NODE_ENV: 'test',
      },
    },
    {
      command:
        'pnpm --filter @chordnori/web exec vite preview --port 4173 --strictPort --host 127.0.0.1',
      url: WEB,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { API_PROXY: API },
    },
    {
      command:
        'pnpm --filter @chordnori/studio exec vite preview --port 4174 --strictPort --host 127.0.0.1',
      url: STUDIO,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { API_PROXY: API },
    },
  ],
});
