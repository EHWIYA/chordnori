import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { E2E_ADMIN, STUDIO } from '../../playwright.config.js';

/** 명세 9장: admin 초안 → 검수 → 배포 → Learn 최신 조회, 수정 시 검수 초기화, 비관리자 차단. */

test('관리자가 만든 강의를 검수·배포하면 Learn에 나타난다', async ({ page }) => {
  const id = `e-major-e2e-${Date.now()}`;
  await page.goto(STUDIO);
  await page.getByLabel('이메일').fill(E2E_ADMIN.email);
  await page.getByLabel('비밀번호').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: '로그인' }).click();

  await expect(page.getByRole('heading', { name: '새 강의' })).toBeVisible();
  await page.getByLabel('콘텐츠 ID').fill(id);
  await page.getByLabel('제목').fill('E 메이저 코드 e2e');
  await page.getByLabel('근음').selectOption({ label: 'E' });
  await page.getByRole('button', { name: '초안 만들기' }).click();

  await expect(page.getByRole('heading', { name: 'E 메이저 코드 e2e' })).toBeVisible();
  // 편집기 화면 접근성 (WCAG A·AA 자동 검사)
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
  await expect(page.getByRole('group', { name: '2번 문제 정답 음' })).toBeVisible();
  const publish = page.getByRole('button', { name: 'v1 배포', exact: true });
  await expect(publish).toBeDisabled();
  await expect(page.getByLabel('0~5초 · 질문 (음표 64)')).toHaveValue(
    'E Major 코드의 구성음은 무엇일까요?',
  );

  for (const name of ['음악 이론', '자막', '정답', '저작권']) {
    await page.getByRole('checkbox', { name: new RegExp(name) }).check();
  }
  await page.getByRole('button', { name: '검수 기록' }).click();
  await expect(page.getByRole('status')).toHaveText('검수를 기록했습니다.');
  await publish.click();
  await expect(page.getByRole('status')).toContainText('v1을 배포했습니다');
  await expect(page.getByRole('table', { name: '배포 이력' })).toContainText('v1');

  // 수정하면 검수가 초기화되고 배포할 수 없다
  await page.getByLabel('0~5초 · 질문 (음표 64)').fill('E 메이저 코드는 어떤 음으로 만들까요?');
  await page.getByRole('button', { name: '초안 저장' }).click();
  await expect(page.getByRole('status')).toContainText('초안을 저장했습니다');
  await expect(page.getByRole('checkbox', { name: /음악 이론/ })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'v2 배포', exact: true })).toBeDisabled();

  // Learn은 배포된 v1만 보여 준다 (저장만 한 초안 문구는 아직 공개되지 않음)
  await page.goto(`/#/shorts/${id}`);
  await expect(page.getByRole('heading', { name: 'E 메이저 코드 e2e' })).toBeVisible();
  await expect(page.locator('.captionbox')).toHaveText('E Major 코드의 구성음은 무엇일까요?');
});

test('학습자 계정은 Studio를 쓸 수 없다', async ({ page, request }) => {
  const email = `learner-${Date.now()}@example.test`;
  const r = await request.post('/api/v1/auth/register', {
    data: { email, password: 'learner-pass-1' },
  });
  expect(r.status()).toBe(201);
  await page.goto(STUDIO);
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill('learner-pass-1');
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.getByRole('heading', { name: '권한이 없습니다' })).toBeVisible();
});
