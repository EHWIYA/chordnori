import { describe, expect, it } from 'vitest';
import { MemoryStore } from './memory-store.js';
import { AttemptConflictError, lessonKey, markStarted, submitAnswer, summary } from './model.js';
import type { SubmitInput } from './model.js';

const lesson = { id: 'c-major', version: 1 };
const EXPLANATION = '반음 공식 0, 4, 7에 따라 C · E · G입니다.';
/** 가짜 문제 두 개: q1 객관식(정답 2), q2 OX(정답 참). 정답은 채점 흉내에만 있다. */
const RIGHT = { q1: { type: 'choice', index: 2 }, q2: { type: 'ox', value: true } } as const;
const WRONG = { q1: { type: 'choice', index: 3 }, q2: { type: 'ox', value: false } } as const;
let gradeCalls = 0;

type Q = keyof typeof RIGHT;
interface Try {
  clientAttemptId: string;
  q?: Q;
  ok: boolean;
  now: Date;
}

/** 서버 채점을 흉내 낸다 (정답은 서버에만 있다). */
function answer(s: MemoryStore, { clientAttemptId, q = 'q1', ok, now }: Try) {
  const a = ok ? RIGHT[q] : WRONG[q];
  return submitAnswer(s, {
    clientAttemptId,
    lesson,
    questionId: q,
    answer: a,
    totalQuestions: 2,
    now,
    grade: async () => {
      gradeCalls++;
      return {
        correct: JSON.stringify(a) === JSON.stringify(RIGHT[q]),
        explanation: EXPLANATION,
        ruleVersion: 2,
      };
    },
  } satisfies SubmitInput);
}
const DAY = 86_400_000;
const t0 = new Date('2026-12-15T00:00:00.000Z');
const at = (days: number) => new Date(t0.getTime() + days * DAY);

describe('submitAnswer: 게스트 기록 (채점은 서버)', () => {
  it('모든 문제를 한 번 이상 맞혀야 진도가 완료된다', async () => {
    const s = new MemoryStore();
    const r = await answer(s, { clientAttemptId: 'a1', ok: true, now: t0 });
    expect(r).toMatchObject({ correct: true, explanation: EXPLANATION, review: null });
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('started');
    await answer(s, { clientAttemptId: 'a2', q: 'q1', ok: true, now: t0 });
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('started');
    await answer(s, { clientAttemptId: 'a3', q: 'q2', ok: true, now: at(1) });
    expect(await s.getProgress(lessonKey(lesson))).toMatchObject({
      status: 'completed',
      completedAt: at(1).toISOString(),
    });
    expect(await s.listReviews()).toEqual([]);
  });

  it('오답이면 즉시 복습 대상(stage 0)으로 저장하고 시도 기록에 문제·답·버전을 남긴다', async () => {
    const s = new MemoryStore();
    const r = await answer(s, { clientAttemptId: 'a1', q: 'q2', ok: false, now: t0 });
    expect(r.correct).toBe(false);
    expect(r.review).toMatchObject({ stage: 0, dueAt: t0.toISOString(), wrongCount: 1 });
    const [attempt] = await s.listAttempts(10);
    expect(attempt).toMatchObject({
      clientAttemptId: 'a1',
      lessonId: 'c-major',
      version: 1,
      questionId: 'q2',
      answer: { type: 'ox', value: false },
      correct: false,
      ruleVersion: expect.any(Number),
    });
  });

  it('복습에서 맞히면 1일 → 3일 … 간격이 늘고 6번째 성공에서 복습이 끝난다', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'w', ok: false, now: t0 });
    let day = 0;
    for (const [i, gap] of [1, 3, 7, 14, 30].entries()) {
      const r = await answer(s, { clientAttemptId: `r${i}`, ok: true, now: at(day) });
      expect(r.review).toMatchObject({ stage: i + 1, dueAt: at(day + gap).toISOString() });
      day += gap;
    }
    const last = await answer(s, { clientAttemptId: 'r5', ok: true, now: at(day) });
    expect(last.review).toMatchObject({ completed: true, dueAt: null });
  });

  it('같은 날 여러 문제를 맞혀도 복습 단계는 한 번만 오른다', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'w', ok: false, now: t0 });
    await answer(s, { clientAttemptId: 'r1', q: 'q1', ok: true, now: t0 });
    const r = await answer(s, { clientAttemptId: 'r2', q: 'q2', ok: true, now: t0 });
    expect(r.review).toMatchObject({ stage: 1, dueAt: at(1).toISOString() });
  });

  it('같은 clientAttemptId·같은 답은 다시 처리하지 않고 처음 결과를 돌려준다', async () => {
    const s = new MemoryStore();
    const first = await answer(s, { clientAttemptId: 'a1', ok: false, now: t0 });
    const again = await answer(s, { clientAttemptId: 'a1', ok: false, now: at(1) });
    expect(again).toEqual(first);
    expect(await s.listAttempts(10)).toHaveLength(1);
    expect((await s.listReviews())[0]!.wrongCount).toBe(1);
  });

  it('이미 기록한 시도는 서버에 다시 채점을 요청하지 않는다', async () => {
    const s = new MemoryStore();
    gradeCalls = 0;
    await answer(s, { clientAttemptId: 'a1', ok: false, now: t0 });
    await answer(s, { clientAttemptId: 'a1', ok: false, now: t0 });
    expect(gradeCalls).toBe(1);
  });

  it('채점 요청이 실패하면 아무것도 기록하지 않는다', async () => {
    const s = new MemoryStore();
    await expect(
      submitAnswer(s, {
        clientAttemptId: 'a1',
        lesson,
        questionId: 'q1',
        answer: RIGHT.q1,
        totalQuestions: 2,
        now: t0,
        grade: () => Promise.reject(new Error('offline')),
      }),
    ).rejects.toThrow('offline');
    expect(await s.listAttempts(10)).toEqual([]);
  });

  it('같은 clientAttemptId에 다른 답이나 다른 문제는 충돌로 거부한다 (서버 409와 같은 규칙)', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', ok: false, now: t0 });
    await expect(answer(s, { clientAttemptId: 'a1', ok: true, now: t0 })).rejects.toBeInstanceOf(
      AttemptConflictError,
    );
    await expect(
      answer(s, { clientAttemptId: 'a1', q: 'q2', ok: false, now: t0 }),
    ).rejects.toBeInstanceOf(AttemptConflictError);
  });

  it('완료한 진도는 나중에 틀려도 완료로 남는다 (진도는 단조 증가)', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', q: 'q1', ok: true, now: t0 });
    await answer(s, { clientAttemptId: 'a2', q: 'q2', ok: true, now: t0 });
    await answer(s, { clientAttemptId: 'a3', ok: false, now: at(1) });
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('completed');
  });

  it('잘못된 답 형식·문제 수는 저장하지 않고 거부한다', async () => {
    const s = new MemoryStore();
    const base = {
      clientAttemptId: 'a1',
      lesson,
      questionId: 'q1',
      now: t0,
      grade: async () => ({ correct: true, explanation: '', ruleVersion: 2 }),
    };
    await expect(
      submitAnswer(s, { ...base, answer: { type: 'piano' } as never, totalQuestions: 2 }),
    ).rejects.toThrow(RangeError);
    await expect(submitAnswer(s, { ...base, answer: RIGHT.q1, totalQuestions: 0 })).rejects.toThrow(
      RangeError,
    );
    expect(await s.listAttempts(10)).toEqual([]);
  });
});

describe('markStarted', () => {
  it('처음 재생하면 started, 완료된 진도는 바꾸지 않는다', async () => {
    const s = new MemoryStore();
    await markStarted(s, lesson, t0);
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('started');
    await answer(s, { clientAttemptId: 'a1', q: 'q1', ok: true, now: at(1) });
    await answer(s, { clientAttemptId: 'a2', q: 'q2', ok: true, now: at(1) });
    await markStarted(s, lesson, at(2));
    expect((await s.getProgress(lessonKey(lesson)))?.status).toBe('completed');
  });
});

describe('summary', () => {
  it('완료 수·정답률·지금 복습할 항목 수를 센다', async () => {
    const s = new MemoryStore();
    await answer(s, { clientAttemptId: 'a1', ok: false, now: t0 });
    await answer(s, { clientAttemptId: 'a2', q: 'q1', ok: true, now: t0 });
    await answer(s, { clientAttemptId: 'a3', q: 'q2', ok: true, now: t0 });
    expect(await summary(s, t0)).toEqual({
      completed: 1,
      attempts: 3,
      accuracy: 67,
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
