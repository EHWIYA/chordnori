import { quizSchema, CHORD_TYPES } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  CHORD_QUALITIES,
  FIFTH_NAMES,
  ROOT_NAMES,
  chord,
  circleNext,
  pitchClassOf,
  spellChord,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { describe, expect, it } from 'vitest';
import { InvalidAnswerError, QUIZ_RULE_VERSION, generate, grade, toLessonQuiz } from './index.js';
import type { Concept, GradableQuestion } from './index.js';

/** 전수 검사는 부하가 큰 CI·NAS에서 기본 5초를 넘을 수 있다 (단독 실행 1초 미만). */
const EXHAUSTIVE_TIMEOUT = 30_000;
const roots = Array.from({ length: 12 }, (_, pc) => pc);
const seeds = Array.from({ length: 10 }, (_, i) => i * 7919 + 1);
const fifthName = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

const chordToneConcepts: Concept[] = roots.flatMap((root) =>
  CHORD_QUALITIES.map((quality) => ({ kind: 'chord-tones' as const, root, quality })),
);
const circleConcepts: Concept[] = roots.flatMap((root) =>
  ([1, -1] as const).map((dir) => ({ kind: 'circle-step' as const, root, dir })),
);
const inversionConcepts: Concept[] = roots.flatMap((root) =>
  CHORD_QUALITIES.flatMap((quality) =>
    CHORD_FORMULAS[quality].map((_, inversion) => ({
      kind: 'inversion-bass' as const,
      root,
      quality,
      inversion,
    })),
  ),
);
const allConcepts = [...chordToneConcepts, ...circleConcepts, ...inversionConcepts];

/** 퀴즈 엔진과 별개로 구한 정답 보기. */
function expectedCorrect(c: Concept): string {
  switch (c.kind) {
    case 'chord-tones':
      return spellChord(ROOT_NAMES[c.root]!, c.quality).join(' · ');
    case 'circle-step':
      return fifthName(circleNext(c.root, c.dir));
    case 'inversion-bass':
      return spellChord(ROOT_NAMES[c.root]!, c.quality)[c.inversion]!;
  }
}

describe('계약 일치', () => {
  it('content-schema의 코드 종류와 music-engine의 코드 종류가 같다', () => {
    expect([...CHORD_TYPES]).toEqual([...CHORD_QUALITIES]);
  });
});

describe('generate(concept, seed)', () => {
  it('같은 개념·seed는 항상 같은 문제를 만든다 (결정적)', () => {
    for (const c of allConcepts) {
      expect(generate(c, 42)).toEqual(generate(c, 42));
    }
  });

  it(
    '모든 개념 × seed 10개: 보기 4개가 서로 다르고 정답이 정확히 하나 있다',
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      for (const c of allConcepts) {
        for (const seed of seeds) {
          const q = generate(c, seed);
          const label = `${JSON.stringify(c)} seed=${seed}`;
          expect(q.options, label).toHaveLength(4);
          expect(new Set(q.options).size, label).toBe(4);
          expect(q.answerSpec, label).toEqual({ type: 'choice', answer: expect.any(Number) });
          const answer = (q.answerSpec as { answer: number }).answer;
          expect(q.options[answer], label).toBe(expectedCorrect(c));
          expect(
            q.options.filter((o) => o === expectedCorrect(c)),
            label,
          ).toHaveLength(1);
          expect(q.ruleVersion).toBe(QUIZ_RULE_VERSION);
        }
      }
    },
  );

  it(
    '음이름 보기는 이명동음으로 정답과 같은 소리가 나는 오답을 넣지 않는다',
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      for (const c of [...circleConcepts, ...inversionConcepts]) {
        for (const seed of seeds) {
          const pcs = generate(c, seed).options.map(pitchClassOf);
          expect(new Set(pcs).size, JSON.stringify(c)).toBe(4);
        }
      }
    },
  );

  it('규칙 v2: 구성음 문제의 보기는 모두 정답과 음 개수가 같다', () => {
    expect(QUIZ_RULE_VERSION).toBe(2);
    for (const c of chordToneConcepts) {
      for (const seed of seeds) {
        const q = generate(c, seed);
        const size = CHORD_FORMULAS[(c as { quality: ChordQuality }).quality].length;
        expect(
          q.options.map((o) => o.split(' · ').length),
          JSON.stringify(c),
        ).toEqual([size, size, size, size]);
      }
    }
  });

  it('3화음 전위 문제의 오답 하나는 코드 밖의 음이다', () => {
    const c: Concept = { kind: 'inversion-bass', root: 1, quality: 'Major', inversion: 1 };
    const chordPcs = new Set(chord(1, 'Major').midi.map((m) => m % 12));
    for (const seed of seeds) {
      const outside = generate(c, seed).options.filter((o) => !chordPcs.has(pitchClassOf(o)));
      expect(outside).toHaveLength(1);
    }
  });

  it('seed에 따라 정답 위치가 바뀐다', () => {
    const c: Concept = { kind: 'chord-tones', root: 0, quality: 'Major' };
    const positions = new Set(
      Array.from({ length: 40 }, (_, s) => {
        const q = generate(c, s);
        return (q.answerSpec as { answer: number }).answer;
      }),
    );
    expect(positions.size).toBe(4);
  });

  it('문구는 프로토타입 형식을 따른다', () => {
    const q = generate({ kind: 'chord-tones', root: 1, quality: 'aug' }, 1);
    expect(q.prompt).toBe('C♯ aug의 구성음은?');
    expect(q.explanation).toBe('반음 공식 0, 4, 8에 따라 C♯ · E♯ · G♯♯입니다.');
    const c = generate({ kind: 'circle-step', root: 0, dir: -1 }, 1);
    expect(c.prompt).toBe('C에서 완전5도 하행하면?');
    expect(c.explanation).toBe('−7반음 이동하므로 F입니다.');
    const i = generate({ kind: 'inversion-bass', root: 0, quality: 'Maj7', inversion: 3 }, 1);
    expect(i.prompt).toBe('C Maj7 3전위의 최저음은?');
    expect(i.explanation).toBe('3전위는 7음 B가 맨 아래에 오는 형태입니다.');
    const r = generate({ kind: 'inversion-bass', root: 0, quality: 'Major', inversion: 0 }, 1);
    expect(r.prompt).toBe('C Major 기본형의 최저음은?');
    expect(r.explanation).toBe('기본형은 근음 C가 맨 아래에 오는 형태입니다.');
  });

  it('생성한 문제는 강의 퀴즈 계약(content-schema)을 통과한다', () => {
    for (const c of allConcepts) {
      expect(quizSchema.safeParse(toLessonQuiz(generate(c, 3))).success, JSON.stringify(c)).toBe(
        true,
      );
    }
  });

  it('잘못된 개념과 seed는 거부한다', () => {
    expect(() => generate({ kind: 'chord-tones', root: 12, quality: 'Major' }, 1)).toThrow(
      RangeError,
    );
    expect(() =>
      generate({ kind: 'inversion-bass', root: 0, quality: 'Major', inversion: 3 }, 1),
    ).toThrow(RangeError);
    expect(() => generate({ kind: 'chord-tones', root: 0, quality: 'Major' }, -1)).toThrow(
      RangeError,
    );
    expect(() =>
      generate({ kind: 'chord-tones', root: 0, quality: 'sus4' as ChordQuality }, 1),
    ).toThrow(RangeError);
  });
});

describe('grade(questionVersion, answer)', () => {
  const base = {
    questionId: 'q1',
    version: 2,
    ruleVersion: QUIZ_RULE_VERSION,
    explanation: '해설',
  };

  it('객관식은 보기 번호를 비교하고 버전·해설을 돌려준다', () => {
    const q: GradableQuestion = { ...base, answerSpec: { type: 'choice', answer: 2 } };
    expect(grade(q, { type: 'choice', index: 2 })).toEqual({
      questionId: 'q1',
      questionVersion: 2,
      ruleVersion: QUIZ_RULE_VERSION,
      correct: true,
      explanation: '해설',
    });
    expect(grade(q, { type: 'choice', index: 1 }).correct).toBe(false);
  });

  it('구성음은 순서·옥타브·중복과 관계없이 집합으로 비교한다', () => {
    const q: GradableQuestion = {
      ...base,
      answerSpec: { type: 'pitch-set', pitchClasses: [0, 4, 7] },
    };
    expect(grade(q, { type: 'pitch-set', notes: [67, 60, 76] }).correct).toBe(true);
    expect(grade(q, { type: 'pitch-set', notes: [7, 4, 0, 12] }).correct).toBe(true);
    expect(grade(q, { type: 'pitch-set', notes: [60, 64] }).correct).toBe(false);
    expect(grade(q, { type: 'pitch-set', notes: [60, 64, 67, 71] }).correct).toBe(false);
    expect(grade(q, { type: 'pitch-set', notes: [60, 63, 67] }).correct).toBe(false);
  });

  it('전위는 최저음의 피치 클래스로 비교한다', () => {
    const v = chord(0, 'Major', 1);
    const q: GradableQuestion = { ...base, answerSpec: { type: 'bass', pitchClass: v.bass } };
    expect(grade(q, { type: 'bass', note: 64 }).correct).toBe(true);
    expect(grade(q, { type: 'bass', note: 4 }).correct).toBe(true);
    expect(grade(q, { type: 'bass', note: 60 }).correct).toBe(false);
  });

  it('문제와 답의 형식이 다르거나 값이 잘못되면 InvalidAnswerError', () => {
    const q: GradableQuestion = { ...base, answerSpec: { type: 'choice', answer: 0 } };
    expect(() => grade(q, { type: 'bass', note: 60 })).toThrow(InvalidAnswerError);
    expect(() => grade(q, { type: 'choice', index: 4 })).toThrow(InvalidAnswerError);
    expect(() => grade(q, { type: 'choice', index: 0.5 })).toThrow(InvalidAnswerError);
    expect(() => grade(q, null)).toThrow(InvalidAnswerError);
    const s: GradableQuestion = { ...base, answerSpec: { type: 'pitch-set', pitchClasses: [0] } };
    expect(() => grade(s, { type: 'pitch-set', notes: [128] })).toThrow(InvalidAnswerError);
    expect(() => grade(s, { type: 'pitch-set', notes: [] })).toThrow(InvalidAnswerError);
  });

  it('생성한 문제를 그대로 채점할 수 있다', () => {
    const q = generate({ kind: 'chord-tones', root: 5, quality: 'm7' }, 9);
    const answer = (q.answerSpec as { answer: number }).answer;
    const gq: GradableQuestion = { ...q, questionId: 'gen', version: 1 };
    expect(grade(gq, { type: 'choice', index: answer }).correct).toBe(true);
    expect(grade(gq, { type: 'choice', index: (answer + 1) % 4 }).correct).toBe(false);
  });
});

describe('grade: OX', () => {
  const ox = (answer: boolean) => ({
    questionId: 'q-ox',
    version: 1,
    ruleVersion: QUIZ_RULE_VERSION,
    answerSpec: { type: 'ox' as const, answer },
    explanation: '해설',
  });

  it('참·거짓을 비교한다', () => {
    expect(grade(ox(true), { type: 'ox', value: true }).correct).toBe(true);
    expect(grade(ox(true), { type: 'ox', value: false }).correct).toBe(false);
    expect(grade(ox(false), { type: 'ox', value: false }).correct).toBe(true);
  });

  it('불리언이 아니거나 형식이 다르면 InvalidAnswerError', () => {
    expect(() => grade(ox(true), { type: 'ox', value: 'O' })).toThrow(InvalidAnswerError);
    expect(() => grade(ox(true), { type: 'choice', index: 0 })).toThrow(InvalidAnswerError);
  });
});
