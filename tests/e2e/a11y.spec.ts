import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * 6단계 접근성 QA (명세 9장): 화면마다 axe-core로 WCAG 2.2 A·AA 규칙을 검사하고,
 * 누르는 건반이 390px 화면에서도 44px 이상인지 잰다. 자동 검사가 못 잡는 항목(스크린리더 실제 낭독)은 QA 문서에 따로 적는다.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, where: string, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  const summary = violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, where).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => indexedDB.deleteDatabase('chordnori-guest'));
  await page.reload();
});

test('Learn 다섯 화면에 WCAG A·AA 위반이 없다', async ({ page }) => {
  await expect(page.getByRole('heading', { name: '음악을 이해하는 시간' })).toBeVisible();
  await expectNoViolations(page, '홈');
  for (const [hash, heading] of [
    ['#/shorts/c-major', 'C 메이저 코드'],
    ['#/practice', null],
    ['#/review', null],
    ['#/me', null],
  ] as const) {
    await page.goto(`/${hash}`);
    if (heading) await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoViolations(page, hash);
  }
});

test('퀴즈 창(객관식·건반 문제)에 위반이 없고, 누르는 건반은 44px 이상이다', async ({ page }) => {
  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('· 1 / 5');
  await expectNoViolations(page, '퀴즈 1 (객관식)', 'dialog');

  // 2번은 구성음 고르기 (c-major 배포본 순서)
  await dialog.getByRole('button', { name: 'C · E · G', exact: true }).click();
  await dialog.getByRole('button', { name: '다음 문제 →' }).click();
  await expect(dialog.getByRole('group', { name: '구성음 고르기 건반' })).toBeVisible();
  await expectNoViolations(page, '퀴즈 2 (구성음)', 'dialog');
  const whites = dialog.locator('.key:not(.black)');
  const sizes = await whites.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return Math.min(r.width, r.height);
    }),
  );
  expect(sizes.length).toBe(14);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
});
