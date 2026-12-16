// 포트폴리오 화면 캡처: 로컬 서버(30강·가짜 계정)를 띄우고 Learn·Studio 주요 화면을 찍는다.
// 사용 (저장소 루트, 빌드 뒤 · pnpm db:up 필요): node tools/portfolio/screens.mjs
// 결과: docs/portfolio/screens/*.png (가짜 데이터만 담긴다)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { ADMIN, ROOT, STUDIO, WEB, startServers } from '../lib/servers.mjs';

const out = join(ROOT, 'docs/portfolio/screens');
mkdirSync(out, { recursive: true });
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`) });
const settle = (page) => page.waitForLoadState('networkidle');

const stop = await startServers({ studio: true });
const browser = await chromium.launch();
try {
  const desktop = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    locale: 'ko-KR',
  });
  await desktop.goto(WEB);
  await desktop.getByRole('heading', { name: '음악을 이해하는 시간' }).waitFor();
  await settle(desktop);
  await shot(desktop, 'learn-home');

  await desktop.goto(`${WEB}/#/shorts/ii-v-i`);
  await desktop.getByRole('heading', { name: 'ii–V–I 진행' }).waitFor();
  await desktop.getByRole('button', { name: /30초/ }).click();
  await settle(desktop);
  await shot(desktop, 'learn-shorts');

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ko-KR',
  });
  await mobile.goto(`${WEB}/#/shorts/c-major`);
  await mobile.getByRole('button', { name: '퀴즈 도전 →' }).click();
  const dialog = mobile.getByRole('dialog');
  await dialog.getByRole('button', { name: 'C · E · G', exact: true }).click();
  await dialog.getByRole('button', { name: '다음 문제 →' }).click();
  for (const name of ['C4', 'E4', 'G4']) {
    const key = dialog.getByRole('button', { name, exact: true });
    const box = await key.boundingBox();
    await key.click({ position: { x: box.width / 2, y: box.height - 16 } });
  }
  await shot(mobile, 'learn-quiz-mobile');

  const studio = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR' });
  await studio.goto(STUDIO);
  await studio.getByLabel('이메일').fill(ADMIN.email);
  await studio.getByLabel('비밀번호').fill(ADMIN.password);
  await studio.getByRole('button', { name: '로그인' }).click();
  await studio.getByRole('button', { name: /ii–V–I 진행/ }).click();
  await studio.getByRole('heading', { name: 'ii–V–I 진행' }).waitFor();
  await settle(studio);
  await studio.evaluate(() => window.scrollTo(0, 0));
  await shot(studio, 'studio-editor');
  console.log(`저장: ${out}`);
} finally {
  await browser.close();
  stop();
}
