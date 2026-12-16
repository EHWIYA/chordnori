import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** 회원 흐름: 가입 → 서버 채점 → 오답노트(서버) → 새로고침 뒤 로그인 유지 → 로그아웃하면 게스트 기록과 분리. */

const lesson = JSON.parse(
  readFileSync(new URL('../../contents/published/c-major.json', import.meta.url), 'utf8'),
) as { questions: { options?: string[]; answer: number }[] };
const q1 = lesson.questions[0]!;
const wrongOption = q1.options![(q1.answer + 1) % 4]!;

const nav = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: '주 메뉴' })
    .getByRole('button', { name, exact: true })
    .click();

test('회원 가입부터 서버 기록·로그아웃까지', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const email = `member-${info.project.name}-${Date.now()}@example.test`;

  await page.goto('/#/me');
  await expect(page.locator('.tag')).toHaveText('● 게스트 학습');
  await page.getByRole('button', { name: '처음이신가요? 회원가입' }).click();
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill('member-pass-1234');
  await page.getByRole('button', { name: '가입하기' }).click();
  await expect(page.locator('.tag')).toHaveText('● 회원 학습');
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.locator('.stats')).toContainText('0 / 30');

  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: wrongOption, exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('오답이에요');
  await expect(dialog).toContainText('채점과 기록은 서버에 저장됩니다.');
  await page.keyboard.press('Escape');

  await nav(page, '복습');
  const row = page.locator('.reviewrow').filter({ hasText: 'C 메이저 코드' });
  await expect(row).toContainText('지금 복습 가능');
  await expect(row).toContainText('오답 1회 · 복습 단계 0 / 5');

  // 새로고침해도 HttpOnly refresh 쿠키로 로그인이 이어지고 기록은 서버에서 온다
  await page.reload();
  await expect(page.locator('.tag')).toHaveText('● 회원 학습');
  await expect(page.locator('.reviewrow').filter({ hasText: 'C 메이저 코드' })).toContainText(
    '오답 1회',
  );

  // 로그아웃하면 게스트(이 브라우저) 기록만 보인다
  await nav(page, '마이페이지');
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.locator('.tag')).toHaveText('● 게스트 학습');
  await expect(page.getByText('아직 퀴즈 기록이 없습니다.')).toBeVisible();
  await page.reload();
  await expect(page.locator('.tag')).toHaveText('● 게스트 학습');

  // 다시 로그인하면 서버 기록이 돌아온다
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill('member-pass-1234');
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.locator('.reviewrow')).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('틀린 비밀번호는 오류를 보여 주고 게스트로 남는다', async ({ page }) => {
  await page.goto('/#/me');
  await page.getByLabel('이메일').fill('nobody@example.test');
  await page.getByLabel('비밀번호').fill('wrong-password-1');
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.getByRole('alert')).toContainText('이메일 또는 비밀번호가 올바르지 않습니다');
  await expect(page.locator('.tag')).toHaveText('● 게스트 학습');
});
