import { describe, expect, it } from 'vitest';
import { REVIEW_INTERVAL_DAYS, isDue, transition } from './index.js';
import type { ReviewState } from './index.js';

const DAY = 86_400_000;
const t0 = new Date(Date.UTC(2026, 2, 28, 1, 30)); // 유럽 서머타임 전환일 근처: UTC 계산은 영향 없음
const at = (ms: number) => new Date(t0.getTime() + ms);

let seq = 0;
const wrong = () => ({ attemptId: `a${++seq}`, correct: false });
const right = () => ({ attemptId: `a${++seq}`, correct: true });

describe('transition: 오답 복습 일정 (명세 L09)', () => {
  it('정답 간격은 1/3/7/14/30일이다', () => {
    expect(REVIEW_INTERVAL_DAYS).toEqual([1, 3, 7, 14, 30]);
  });

  it('처음 틀리면 stage 0으로 즉시 복습 대상이 된다', () => {
    const s = transition(null, wrong(), t0);
    expect(s).toMatchObject({ stage: 0, dueAt: t0.toISOString(), wrongCount: 1, completed: false });
  });

  it('복습 기록이 없을 때 맞히면 복습 대상을 만들지 않는다', () => {
    expect(transition(null, right(), t0)).toBeNull();
  });

  it('연속 정답마다 1/3/7/14/30일 뒤로 미루고 6번째 성공에서 종료한다', () => {
    let s = transition(null, wrong(), t0)!;
    let now = t0;
    const expectedDue = [1, 3, 7, 14, 30];
    for (let i = 0; i < 5; i++) {
      s = transition(s, right(), now)!;
      expect(s.stage).toBe(i + 1);
      expect(s.dueAt).toBe(new Date(now.getTime() + expectedDue[i]! * DAY).toISOString());
      expect(s.completed).toBe(false);
      now = new Date(s.dueAt!);
    }
    s = transition(s, right(), now)!;
    expect(s).toMatchObject({ stage: 5, completed: true, dueAt: null });
  });

  it('중간에 틀리면 stage 0 즉시로 돌아가고 오답 수가 늘어난다', () => {
    let s = transition(null, wrong(), t0)!;
    s = transition(s, right(), t0)!;
    s = transition(s, right(), at(DAY))!;
    expect(s.stage).toBe(2);
    s = transition(s, wrong(), at(4 * DAY))!;
    expect(s).toMatchObject({ stage: 0, dueAt: at(4 * DAY).toISOString(), wrongCount: 2 });
  });

  it('예정 시각 전에 맞히면 단계를 올리지 않는다 (한 강의의 여러 문제를 한 번에 맞혀도 한 단계)', () => {
    let s = transition(null, wrong(), t0)!;
    s = transition(s, right(), t0)!;
    expect(s.stage).toBe(1);
    const early = transition(s, right(), at(DAY / 2))!;
    expect(early).toMatchObject({ stage: 1, dueAt: s.dueAt, wrongCount: 1, completed: false });
    expect(early.lastAttemptId).not.toBe(s.lastAttemptId);
    expect(transition(early, right(), at(DAY))!.stage).toBe(2);
  });

  it('종료된 항목을 다시 틀리면 stage 0으로 다시 연다', () => {
    const done: ReviewState = {
      stage: 5,
      dueAt: null,
      wrongCount: 1,
      completed: true,
      lastAttemptId: 'x',
      updatedAt: t0.toISOString(),
    };
    expect(transition(done, wrong(), at(DAY))).toMatchObject({
      stage: 0,
      completed: false,
      wrongCount: 2,
    });
    const kept = transition(done, right(), at(DAY))!;
    expect(kept).toMatchObject({ stage: 5, completed: true, dueAt: null });
  });

  it('같은 attemptId를 다시 보내면 상태를 바꾸지 않는다', () => {
    const first = wrong();
    const s = transition(null, first, t0)!;
    const again = transition(s, { attemptId: first.attemptId, correct: true }, at(DAY));
    expect(again).toBe(s);
  });

  it('모든 시각을 UTC ISO 문자열로 기록한다', () => {
    const s = transition(null, wrong(), t0)!;
    expect(s.dueAt).toMatch(/Z$/);
    expect(s.updatedAt).toBe(t0.toISOString());
  });

  it('잘못된 시각·상태·attemptId는 거부한다', () => {
    expect(() => transition(null, wrong(), new Date(Number.NaN))).toThrow(RangeError);
    expect(() => transition(null, { attemptId: '', correct: false }, t0)).toThrow(RangeError);
    const bad = { ...transition(null, wrong(), t0)!, stage: 6 };
    expect(() => transition(bad, right(), t0)).toThrow(RangeError);
  });
});

describe('isDue', () => {
  it('예정 시각이 지났고 종료되지 않은 항목만 복습 대상이다', () => {
    const s = transition(transition(null, wrong(), t0)!, right(), t0)!;
    expect(isDue(s, at(DAY - 1))).toBe(false);
    expect(isDue(s, at(DAY))).toBe(true);
    expect(isDue({ ...s, completed: true, dueAt: null }, at(100 * DAY))).toBe(false);
  });
});
