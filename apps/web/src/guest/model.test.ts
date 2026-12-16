import { describe, expect, it } from 'vitest';
import { MemoryStore } from './memory-store.js';
import { AttemptConflictError, lessonKey, markStarted, submitAnswer, summary } from './model.js';
import type { SubmitInput } from './model.js';

const lesson = { id: 'c-major', version: 1 };
const right = 2;
const wrong = (right + 1) % 4;
const EXPLANATION = '반음 공식 0, 4, 7에 따라 C · E · G입니다.';
let gradeCalls = 0;

/** 서버 채점을 흉내 낸다 (정답은 서버에만 있다). */
function answer(s: MemoryStore, v: Omit<SubmitInput, 'lesson' | 'grade'>) {
  return submitAnswer(s, {
    ...v,
    lesson,
    grade: async () => {
      gradeCalls++;
      return { correct: v.choice === right, explanation: EXPLANATION, ruleVersion: 2 };
    },
  });
}
const DAY = 86_400_000;
const t0 = new Date('2026-12-15T00:00:00.000Z');
const at = (days: number) => new Date(t0.getTime() + days * DAY);

describe('submitAnswer: 게스트 로컬 채점', () => {
  it('정답이면 진도를 완료로, 복습 항목은 만들지 않는다', async () => {
    const s = new MemoryStore();
    const r = await answer(s, { clientAttemptId: 'a1', choice: right, now: t0 });
    expect(r).toMatchObject({ correct: true, explanation: EXPLANATION, review: null });
    expect(await s.getProgress(lessonKey(lesson))).toMatchObject({
      status: 'completed',
      completedAt: t0.toISOString(),
    });
    expect(await s.listReviews()).toEqual([]);
  });

  it('오답이면 즉시 복습 대상(stage 0)으로 저장하고 시도 기록에 버전을 남긴다', async () => {
    const s = new MemoryStore();
    const r = await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    expect(r.correct).toBe(false);
    expect(r.review).toMatchObject({ stage: 0, dueAt: t0.toISOString(), wrongCount: 1 });
    const [attempt] = await s.listAttempts(10);
    expect(attempt).toMatchObject({
      clientAttemptId: 'a1',
      lessonId: 'c-major',
      version: 1,
      choice: wrong,
      correct: false,
      ruleVersion: expect.any(Number),
    });
    expect((await s.getProgress(lessonKey(lesson)))?.status).not.toBe('completed');
  });

  it('복습에서 맞히면 1일 → 3일 … 간격이 늘고 6번째 성공에서 복습이 끝난다', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'w', choice: wrong, now: t0 });
    let day = 0;
    for (const [i, gap] of [1, 3, 7, 14, 30].entries()) {
      const r = await answer(s, {
        clientAttemptId: `r${i}`,
        choice: right,
        now: at(day),
      });
      expect(r.review).toMatchObject({ stage: i + 1, dueAt: at(day + gap).toISOString() });
      day += gap;
    }
    const last = await answer(s, {
      clientAttemptId: 'r5',
      choice: right,
      now: at(day),
    });
    expect(last.review).toMatchObject({ completed: true, dueAt: null });
  });

  it('같은 clientAttemptId·같은 답은 다시 처리하지 않고 처음 결과를 돌려준다', async () => {
    const s = new MemoryStore();
    const first = await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    const again = await answer(s, {
      clientAttemptId: 'a1',
      choice: wrong,
      now: at(1),
    });
    expect(again).toEqual(first);
    expect(await s.listAttempts(10)).toHaveLength(1);
    expect((await s.listReviews())[0]!.wrongCount).toBe(1);
  });

  it('이미 기록한 시도는 서버에 다시 채점을 요청하지 않는다', async () => {
    const s = new MemoryStore();
    gradeCalls = 0;
    await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    expect(gradeCalls).toBe(1);
  });

  it('채점 요청이 실패하면 아무것도 기록하지 않는다', async () => {
    const s = new MemoryStore();
    await expect(
      submitAnswer(s, {
        clientAttemptId: 'a1',
        lesson,
        choice: right,
        now: t0,
        grade: () => Promise.reject(new Error('offline')),
      }),
    ).rejects.toThrow('offline');
    expect(await s.listAttempts(10)).toEqual([]);
  });

  it('같은 clientAttemptId에 다른 답은 충돌로 거부한다 (서버 409와 같은 규칙)', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    await expect(
      answer(s, { clientAttemptId: 'a1', choice: right, now: t0 }),
    ).rejects.toBeInstanceOf(AttemptConflictError);
  });

  it('완료한 진도는 나중에 틀려도 완료로 남는다 (진도는 단조 증가)', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', choice: right, now: t0 });
    await answer(s, { clientAttemptId: 'a2', choice: wrong, now: at(1) });
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('completed');
  });

  it('잘못된 보기 번호는 저장하지 않고 거부한다', async () => {
    const s = new MemoryStore();
    await expect(answer(s, { clientAttemptId: 'a1', choice: 4, now: t0 })).rejects.toThrow();
    expect(await s.listAttempts(10)).toEqual([]);
  });
});

describe('markStarted', () => {
  it('처음 재생하면 started, 완료된 진도는 바꾸지 않는다', async () => {
    const s = new MemoryStore();
    await markStarted(s, lesson, t0);
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('started');
    await answer(s, { clientAttemptId: 'a1', choice: right, now: at(1) });
    await markStarted(s, lesson, at(2));
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('completed');
  });
});

describe('summary', () => {
  it('완료 수·정답률·지금 복습할 항목 수를 센다', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', choice: wrong, now: t0 });
    await answer(s, { clientAttemptId: 'a2', choice: right, now: t0 });
    expect(await summary(s, t0)).toEqual({
      completed: 1,
      attempts: 2,
      accuracy: 50,
      activeReviews: 1,
      dueReviews: 0,
      lastLessonId: 'c-major',
    });
    expect((await summary(s, at(1))).dueReviews).toBe(1);
  });

  it('기록이 없으면 0', async () => {
    expect(await summary(new MemoryStore(), t0)).toEqual({
      completed: 0,
      attempts: 0,
      accuracy: 0,
      activeReviews: 0,
      dueReviews: 0,
      lastLessonId: null,
    });
  });
});
