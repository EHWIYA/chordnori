import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** 명세 9장 게스트 흐름: 홈 → 숏츠 → 실습 → 퀴즈 → 오답 → 복습 (+ 새로고침 후 유지, 초기화). */

type Q =
  | { type: 'choice'; options: string[]; answer: number }
  | { type: 'ox'; answer: boolean }
  | { type: 'pitch-set'; answer: number[] }
  | { type: 'bass'; answer: number };
const lesson = JSON.parse(
  readFileSync(new URL('../../contents/published/c-major.json', import.meta.url), 'utf8'),
) as { questions: Q[]; steps: { caption: string }[] };
const TOTAL = 30;
const q1 = lesson.questions[0] as Extract<Q, { type: 'choice' }>;
const rightOption = q1.options[q1.answer]!;
const wrongOption = q1.options[(q1.answer + 1) % 4]!;
/** 건반 접근성 이름 (visual-engine: 기본 음이름 + 옥타브). 퀴즈 건반은 C4부터. */
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const key4 = (pc: number) => `${NAMES[pc]}4`;
const T0 = new Date('2026-12-15T09:00:00+09:00');

const nav = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: '주 메뉴' })
    .getByRole('button', { name, exact: true })
    .click();

async function answerQuiz(page: Page, option: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: option, exact: true }).click();
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: T0 });
  await page.goto('/');
  await page.evaluate(() => indexedDB.deleteDatabase('chordnori-guest'));
  await page.reload();
});

test('게스트 학습 전체 흐름', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  // 홈: 출시 커리큘럼 30강, 기록 없음. 첫 강의는 음이름
  await expect(page.getByRole('heading', { name: '음악을 이해하는 시간' })).toBeVisible();
  await expect(page.getByRole('img', { name: `${TOTAL}개 중 0개 완료` })).toBeVisible();
  await page.getByRole('button', { name: '▶ 학습 시작하기' }).click();
  await expect(page).toHaveURL(/#\/shorts\/white-keys$/);
  await expect(page.getByRole('heading', { name: '음이름과 건반' })).toBeVisible();

  // 숏츠: 재생 → 단조 시계로 장면 전환 → 45초 끝
  await page.goto('/#/shorts/c-major');
  const stage = page.locator('.visualstage');
  await expect(stage).toHaveAttribute('data-scene', '0');
  await expect(page.locator('.captionbox')).toHaveText(lesson.steps[0]!.caption);
  await page.getByRole('button', { name: '▶ 재생' }).click();
  await expect.poll(() => page.evaluate(() => window.__chordnoriAudio?.unlocked)).toBe(true);
  await page.clock.runFor(6_000);
  await expect(stage).toHaveAttribute('data-scene', '1');
  await expect(page.locator('.captionbox')).toHaveText(lesson.steps[1]!.caption);
  await expect(page.getByRole('button', { name: /05초/ })).toHaveAttribute('aria-current', 'step');
  expect(await page.evaluate(() => window.__chordnoriAudio?.played)).toBeGreaterThanOrEqual(2);
  await page.clock.runFor(40_000);
  await expect(page.locator('#clock')).toHaveText('0:45 / 0:45');
  await expect(stage).toHaveAttribute('data-scene', '4');
  await expect(page.getByRole('button', { name: '↺ 다시 재생' })).toBeVisible();

  // 구간 목록으로 탐색
  await page.getByRole('button', { name: /30초/ }).click();
  await expect(stage).toHaveAttribute('data-scene', '3');

  // 실습: 강의 코드로 이동, 전위 바꾸기
  await page.getByRole('button', { name: '건반 실습' }).click();
  await expect(page.locator('.chordread')).toHaveText('C Major');
  await page.getByLabel('전위').selectOption('1');
  await expect(page.locator('.chordread')).toHaveText('C Major / E');
  await expect(page.getByRole('button', { name: 'E4 최저음' })).toBeVisible();
  await page.getByRole('tab', { name: '5도권' }).click();
  await page.getByRole('button', { name: 'G 장조' }).click();
  await expect(page.getByRole('button', { name: 'G 장조' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // 퀴즈 1번 오답 → 오답노트 (창을 닫아도 기록은 남는다)
  await page.goBack();
  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).click();
  let dialog = await answerQuiz(page, wrongOption);
  await expect(dialog).toContainText(`QUICK QUIZ · 1 / ${lesson.questions.length}`);
  await expect(dialog.getByRole('status')).toContainText('오답이에요');
  await expect(dialog.getByRole('button', { name: '다음 문제 →' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await nav(page, '복습');
  const row = page.locator('.reviewrow').filter({ hasText: 'C 메이저 코드' });
  await expect(row).toContainText('지금 복습 가능');
  await expect(row).toContainText('오답 1회 · 복습 단계 0 / 5');

  // 복습에서 정답 → 1일 뒤로
  await row.getByRole('button', { name: '다시 풀기' }).click();
  dialog = await answerQuiz(page, rightOption);
  await expect(dialog.getByRole('status')).toContainText('정답입니다!');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('12월 16일 예정');
  await expect(row).toContainText('복습 단계 1 / 5');

  // 새로고침해도 기록 유지 (IndexedDB). 다섯 문제를 다 맞히지 않았으므로 아직 완료는 아니다
  await page.reload();
  await nav(page, '마이페이지');
  await expect(page.locator('.stats')).toContainText(`0 / ${TOTAL}`);
  await expect(page.locator('.stats')).toContainText('50%');
  await expect(page.locator('.reviewrow')).toHaveCount(2);

  // 하루 뒤: 다시 복습할 차례
  await page.clock.setSystemTime(new Date(T0.getTime() + 25 * 3_600_000));
  await nav(page, '복습');
  await expect(page.locator('.reviewrow').first()).toContainText('지금 복습 가능');

  // 초기화
  await nav(page, '마이페이지');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '학습 기록 초기화' }).click();
  await expect(page.locator('.stats')).toContainText(`0 / ${TOTAL}`);
  await expect(page.getByText('아직 퀴즈 기록이 없습니다.')).toBeVisible();

  expect(errors).toEqual([]);
});

test('객관식·OX·구성음·최저음 다섯 문제를 모두 맞히면 학습 완료', async ({ page }) => {
  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).click();
  const dialog = page.getByRole('dialog');
  for (const [i, q] of lesson.questions.entries()) {
    await expect(dialog).toContainText(`· ${i + 1} / ${lesson.questions.length}`);
    if (q.type === 'choice') {
      await dialog.getByRole('button', { name: q.options[q.answer]!, exact: true }).click();
    } else if (q.type === 'ox') {
      await dialog.getByRole('button', { name: q.answer ? '맞다 (O)' : '아니다 (X)' }).click();
    } else {
      const keys = q.type === 'bass' ? [q.answer] : q.answer;
      for (const pc of keys) {
        // 사람처럼 건반 아래쪽을 누른다 (흰건반 위쪽은 검은건반이 덮는다)
        const key = dialog.getByRole('button', { name: key4(pc), exact: true });
        await key.scrollIntoViewIfNeeded();
        const box = (await key.boundingBox())!;
        await key.click({ position: { x: box.width / 2, y: box.height - 16 } });
      }
      await dialog.getByRole('button', { name: '제출' }).click();
    }
    await expect(dialog.getByRole('status').first()).toContainText('정답입니다!');
    if (i < lesson.questions.length - 1)
      await dialog.getByRole('button', { name: '다음 문제 →' }).click();
  }
  await expect(dialog).toContainText(
    `${lesson.questions.length}문제 중 ${lesson.questions.length}개 정답`,
  );
  await dialog.getByRole('button', { name: /학습 완료/ }).click();
  await expect(page.getByText('✓ 학습 완료').first()).toBeVisible();
  await nav(page, '마이페이지');
  await expect(page.locator('.stats')).toContainText(`1 / ${TOTAL}`);
  await expect(page.locator('.stats')).toContainText('100%');
});

test('같은 퀴즈 창에서 답을 두 번 눌러도 기록은 하나다', async ({ page }) => {
  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).click();
  const dialog = page.getByRole('dialog');
  const option = dialog.getByRole('button', { name: wrongOption, exact: true });
  await option.dblclick();
  await expect(option).toBeDisabled();
  await expect(dialog.getByRole('status')).toContainText('오답이에요');
  await page.keyboard.press('Escape');
  await nav(page, '마이페이지');
  await expect(page.locator('.reviewrow')).toHaveCount(1);
});

test('키보드만으로 메뉴 이동과 퀴즈 닫기가 된다', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '본문으로 건너뛰기' })).toBeFocused();
  await page.goto('/#/shorts/c-major');
  await page.getByRole('button', { name: '퀴즈 도전 →' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('잘못된 강의 주소는 첫 강의로 연다', async ({ page }) => {
  await page.goto('/#/shorts/not-exists');
  await expect(page.getByRole('heading', { name: '음이름과 건반' })).toBeVisible();
});
