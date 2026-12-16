import { describe, expect, it } from 'vitest';
import {
  OX_OPTIONS,
  STEP_KINDS,
  STEP_TIMES,
  draftV2Schema,
  lessonV2Schema,
  parseLessonV2Json,
  readDraft,
  readLesson,
  toPublicLessonV2,
  topicSchema,
  upgradeLesson,
} from './index.js';
import type { Lesson, LessonV2 } from './index.js';

const steps = (notes: number[][]) =>
  STEP_KINDS.map((kind, i) => ({
    start: STEP_TIMES[i]!,
    end: STEP_TIMES[i + 1]!,
    kind,
    caption: `${kind} 설명`,
    notes: notes[i]!,
  }));

/** 가짜 v2 샘플: C Major, 문제 4유형. */
function sample(): LessonV2 {
  return {
    schemaVersion: 2,
    id: 'sample-c-major',
    title: 'C 메이저 코드',
    chapter: 1,
    topic: { kind: 'chord', root: 0, quality: 'Major' },
    duration: 45,
    steps: steps([[60], [60, 64], [60, 64, 67], [60, 64, 67], [60, 64, 67]]),
    questions: [
      {
        id: 'q1',
        type: 'choice',
        prompt: '구성음은?',
        options: ['C · E · G', 'C · E♭ · G', 'C · E♭ · G♭', 'C · E · G♯'],
        answer: 0,
        explanation: '0, 4, 7',
      },
      { id: 'q2', type: 'ox', prompt: '3음은 E다', answer: true, explanation: '장3도 위' },
      {
        id: 'q3',
        type: 'pitch-set',
        prompt: '구성음을 고르세요',
        answer: [0, 4, 7],
        explanation: 'C E G',
      },
      { id: 'q4', type: 'bass', prompt: '최저음을 고르세요', answer: 0, explanation: '근음' },
    ],
    version: 1,
    status: 'published',
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('lessonV2Schema', () => {
  it('문제 4유형을 가진 샘플을 통과시킨다', () => {
    expect(lessonV2Schema.parse(sample())).toEqual(sample());
  });

  it.each([
    ['문제 ID 중복', (l: LessonV2) => (l.questions[1]!.id = 'q1')],
    ['문제 없음', (l: LessonV2) => (l.questions = [])],
    [
      '객관식 보기 중복',
      (l: LessonV2) => ((l.questions[0] as { options: string[] }).options[1] = 'C · E · G'),
    ],
    [
      '구성음 정답 중복',
      (l: LessonV2) => ((l.questions[2] as { answer: number[] }).answer = [0, 0]),
    ],
    ['최저음 범위 밖', (l: LessonV2) => ((l.questions[3] as { answer: number }).answer = 12)],
    ['주제 매개변수 누락', (l: LessonV2) => (l.topic = { kind: 'chord', root: 0 } as never)],
    ['알 수 없는 주제', (l: LessonV2) => (l.topic = { kind: 'mode' } as never)],
    ['구간 순서', (l: LessonV2) => (l.steps[1]!.kind = '정리')],
  ])('%s → 거부', (_name, mutate) => {
    const l = clone(sample());
    mutate(l);
    expect(lessonV2Schema.safeParse(l).success).toBe(false);
  });

  it('초안은 버전 없이 status draft', () => {
    const { version: _v, ...rest } = sample();
    expect(draftV2Schema.safeParse({ ...rest, status: 'draft' }).success).toBe(true);
    expect(draftV2Schema.safeParse({ ...rest, status: 'published' }).success).toBe(false);
  });

  it('JSON 문자열은 128KB 상한을 먼저 본다', () => {
    expect(() => parseLessonV2Json(`"${'x'.repeat(128 * 1024)}"`)).toThrow(RangeError);
    expect(parseLessonV2Json(JSON.stringify(sample())).id).toBe('sample-c-major');
  });
});

describe('topicSchema', () => {
  it('13종 주제의 매개변수 범위를 검사한다', () => {
    expect(topicSchema.safeParse({ kind: 'interval', root: 0, semitones: 13 }).success).toBe(false);
    expect(topicSchema.safeParse({ kind: 'function', root: 0, degree: 2 }).success).toBe(false);
    expect(topicSchema.safeParse({ kind: 'progression', root: 0, degrees: [5] }).success).toBe(
      false,
    );
    expect(topicSchema.safeParse({ kind: 'guidetones', root: 7, quality: 'Major' }).success).toBe(
      false,
    );
    expect(
      topicSchema.safeParse({ kind: 'progression', root: 0, degrees: [2, 5, 1] }).success,
    ).toBe(true);
  });
});

describe('공개 DTO', () => {
  it('정답·해설을 빼고, OX에는 두 보기를 준다', () => {
    const p = toPublicLessonV2(sample());
    expect(p.questions).toEqual([
      {
        id: 'q1',
        type: 'choice',
        prompt: '구성음은?',
        options:
          sample().questions[0]!.type === 'choice'
            ? (sample().questions[0] as { options: string[] }).options
            : [],
      },
      { id: 'q2', type: 'ox', prompt: '3음은 E다', options: [...OX_OPTIONS] },
      { id: 'q3', type: 'pitch-set', prompt: '구성음을 고르세요', options: [] },
      { id: 'q4', type: 'bass', prompt: '최저음을 고르세요', options: [] },
    ]);
    expect(JSON.stringify(p)).not.toContain('explanation');
  });
});

describe('v1 → v2 변환 (명세 4장 adapter)', () => {
  const v1: Lesson = {
    schemaVersion: 1,
    id: 'circle-c-up',
    title: '5도권 상행',
    chapter: 2,
    root: 0,
    type: 'Major',
    visual: 'circle',
    dir: 1,
    duration: 45,
    steps: steps([[60], [60, 67], [60, 67, 62], [60, 67, 62], [60, 67, 62]]),
    quiz: {
      prompt: 'C에서 완전5도 상행하면?',
      options: ['G', 'F', 'D', 'C♯'],
      answer: 0,
      explanation: '+7반음',
    },
    version: 3,
    status: 'published',
  };

  it('주제·문제 배열로 바꾸고 나머지는 그대로 둔다', () => {
    const v2 = upgradeLesson(v1);
    expect(lessonV2Schema.parse(v2)).toEqual(v2);
    expect(v2.topic).toEqual({ kind: 'circle', root: 0, dir: 1 });
    expect(v2.questions).toEqual([{ id: 'q1', type: 'choice', ...v1.quiz }]);
    expect(v2).toMatchObject({ schemaVersion: 2, version: 3, steps: v1.steps });
    expect(v2).not.toHaveProperty('quiz');
  });

  it('readLesson은 v1·v2를 모두 v2로 읽고, 잘못된 v1은 거부한다', () => {
    expect(readLesson(v1).topic.kind).toBe('circle');
    expect(readLesson(sample())).toEqual(sample());
    expect(() => readLesson({ ...v1, root: 12 })).toThrow();
  });
});

describe('readDraft', () => {
  it('v1 초안을 v2 초안으로, v2 초안은 그대로 읽는다', () => {
    const { version: _v, status: _s, ...rest } = sample();
    const v2 = { ...rest, status: 'draft' as const };
    expect(readDraft(v2)).toEqual(v2);
    expect(() => readDraft({ ...v2, status: 'published' })).toThrow();
  });
});
