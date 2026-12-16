import { STEP_TIMES, lessonSchema, quizSchema } from '@chordnori/content-schema';
import { CHORD_FORMULAS } from '@chordnori/music-engine';
import { QUIZ_RULE_VERSION } from '@chordnori/quiz-engine';
import { describe, expect, it } from 'vitest';
import { expectedNotes, generate, publish, questionsOf, sceneAt, validate } from './index.js';
import type { DraftInput } from './index.js';

const cMajor: DraftInput = {
  id: 'c-major',
  title: 'C 메이저 코드',
  chapter: 1,
  root: 0,
  type: 'Major',
  visual: 'piano',
  dir: 1,
};
const circleUp: DraftInput = {
  id: 'circle-c-up',
  title: '5도권 상행',
  chapter: 2,
  root: 0,
  type: 'Major',
  visual: 'circle',
  dir: 1,
};

describe('generate(input): 규칙 기반 초안 (Studio S01)', () => {
  it('피아노 강의 대본 5구간은 프로토타입 문구를 따른다', () => {
    expect(generate(cMajor).steps.map((s) => s.caption)).toEqual([
      'C Major 코드의 구성음은 무엇일까요?',
      '근음 C에 0 · 4 · 7반음 공식을 적용합니다.',
      'C · E · G를 건반에서 확인하세요.',
      '세 음을 함께 울려 코드의 소리를 들어보세요.',
      '정리: C Major = C · E · G. 이제 퀴즈로 확인해요.',
    ]);
  });

  it('4화음은 "네 음"으로 안내한다', () => {
    const g7 = generate({ ...cMajor, id: 'g7', root: 7, type: '7' });
    expect(g7.steps[3]!.caption).toBe('네 음을 함께 울려 코드의 소리를 들어보세요.');
    expect(g7.steps[4]!.caption).toBe('정리: G 7 = G · B · D · F. 이제 퀴즈로 확인해요.');
  });

  it('5도권 강의 대본은 프로토타입 문구를 따른다', () => {
    expect(generate(circleUp).steps.map((s) => s.caption)).toEqual([
      'C에서 완전5도 상행하면 어느 조성으로 이동할까요?',
      '완전5도 상행은 +7반음 이동입니다.',
      'C → G → D 순서로 5도권을 따라가 보세요.',
      '세 근음의 움직임을 들어보세요.',
      '정리: C → G → D. 이제 퀴즈로 확인해요.',
    ]);
    expect(generate({ ...circleUp, dir: -1 }).steps[2]!.caption).toBe(
      'C → F → B♭ 순서로 5도권을 따라가 보세요.',
    );
  });

  it('구간 경계·종류·음표가 계약과 공식에 맞는 초안을 만든다', () => {
    const d = generate(cMajor);
    expect(d.status).toBe('draft');
    expect(d.duration).toBe(45);
    expect(d.steps.map((s) => [s.start, s.end])).toEqual([
      [0, 5],
      [5, 15],
      [15, 30],
      [30, 40],
      [40, 45],
    ]);
    expect(d.steps.map((s) => s.notes)).toEqual([
      [60],
      [60, 64],
      [60, 64, 67],
      [60, 64, 67],
      [60, 64, 67],
    ]);
    expect(quizSchema.safeParse(d.quiz).success).toBe(true);
    expect(d.quiz.options[d.quiz.answer]).toBe('C · E · G');
  });

  it('5도권 음표는 근음부터 ±7반음씩, 한 옥타브 안에서 쌓인다', () => {
    expect(generate(circleUp).steps.map((s) => s.notes)).toEqual([
      [60],
      [60, 67],
      [60, 67, 62],
      [60, 67, 62],
      [60, 67, 62],
    ]);
    expect(generate({ ...circleUp, dir: -1 }).steps[2]!.notes).toEqual([60, 65, 70]);
    expect(generate(circleUp).quiz.options[generate(circleUp).quiz.answer]).toBe('G');
  });

  it('같은 입력이면 같은 초안이다 (퀴즈 seed는 ID에서 정한다)', () => {
    expect(generate(cMajor)).toEqual(generate(cMajor));
  });

  it('잘못된 입력은 거부한다', () => {
    expect(() => generate({ ...cMajor, id: '한글' })).toThrow();
    expect(() => generate({ ...cMajor, root: 12 })).toThrow();
    expect(() => generate({ ...cMajor, type: 'sus4' as 'Major' })).toThrow();
  });
});

describe('expectedNotes', () => {
  it('8종 × 12근음 피아노 강의는 1음 → 2음 → 전체 구성음 순서다', () => {
    for (let root = 0; root < 12; root++) {
      for (const [type, formula] of Object.entries(CHORD_FORMULAS)) {
        const l = { visual: 'piano' as const, root, type: type as 'Major', dir: 1 as const };
        const all = formula.map((i) => 60 + root + i);
        expect(expectedNotes(l, 0)).toEqual(all.slice(0, 1));
        expect(expectedNotes(l, 1)).toEqual(all.slice(0, 2));
        for (const i of [2, 3, 4]) expect(expectedNotes(l, i)).toEqual(all);
      }
    }
  });
});

describe('validate(snapshot)', () => {
  const published = publish(generate(cMajor), 1);

  it('계약과 공식에 맞는 배포본을 통과시킨다', () => {
    expect(validate(published)).toEqual({ ok: true, lesson: published });
    expect(lessonSchema.parse(published)).toEqual(published);
  });

  it('음표가 공식과 다르면 구간 위치와 함께 거부한다', () => {
    const bad = structuredClone(published);
    bad.steps[2]!.notes = [60, 63, 67];
    const r = validate(bad);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual([
      { path: 'steps.2.notes', message: '3번째 구간 음표가 공식과 다릅니다 (기대: 60,64,67)' },
    ]);
  });

  it('계약 위반은 Zod 오류 위치를 그대로 알려준다', () => {
    const r = validate({ ...published, status: 'draft' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.map((e) => e.path)).toEqual(['status']);
  });
});

describe('publish(draft, version)', () => {
  it('초안을 지정한 버전의 배포본으로 만든다', () => {
    const l = publish(generate(cMajor), 3);
    expect(l).toMatchObject({ status: 'published', version: 3, id: 'c-major' });
  });

  it('검증에 실패하면 배포본을 만들지 않는다', () => {
    const d = generate(cMajor);
    d.steps[0]!.caption = '   ';
    expect(() => publish(d, 1)).toThrow(/steps\.0\.caption/);
    expect(() => publish(generate(cMajor), 0)).toThrow(/version/);
  });
});

describe('sceneAt(snapshot, timeMs)', () => {
  const lesson = publish(generate(cMajor), 1);

  it('구간 경계에서 다음 장면으로 넘어간다', () => {
    const cases: [number, number][] = [
      [0, 0],
      [4_999, 0],
      [5_000, 1],
      [14_999, 1],
      [15_000, 2],
      [29_999, 2],
      [30_000, 3],
      [39_999, 3],
      [40_000, 4],
      [44_999, 4],
    ];
    for (const [t, index] of cases) expect(sceneAt(lesson, t).index, `${t}ms`).toBe(index);
  });

  it('범위를 벗어난 시간은 0~45초로 자르고, 끝에서는 마지막 장면을 유지한다', () => {
    expect(sceneAt(lesson, -100)).toMatchObject({ index: 0, timeMs: 0 });
    expect(sceneAt(lesson, 45_000)).toMatchObject({ index: 4, timeMs: 45_000, progress: 1 });
    expect(sceneAt(lesson, 90_000)).toMatchObject({ index: 4, timeMs: 45_000 });
  });

  it('장면의 자막·음표·구간 안 진행률을 준다', () => {
    const s = sceneAt(lesson, 10_000);
    expect(s).toMatchObject({
      index: 1,
      kind: '원리',
      caption: lesson.steps[1]!.caption,
      notes: [60, 64],
      startMs: 5_000,
      endMs: 15_000,
      progress: 0.5,
    });
    expect(STEP_TIMES).toHaveLength(6);
  });

  it('숫자가 아닌 시간은 거부한다', () => {
    expect(() => sceneAt(lesson, Number.NaN)).toThrow(RangeError);
  });
});
describe('questionsOf(lesson): 배포본 → 서버 채점용 문제', () => {
  it('schemaVersion 1은 강의 퀴즈 하나를 객관식 문제로 만든다', () => {
    const lesson = publish(generate(cMajor), 1);
    const qs = questionsOf(lesson);
    expect(qs).toHaveLength(1);
    expect(qs[0]).toEqual({
      sortOrder: 0,
      type: 'choice',
      prompt: lesson.quiz.prompt,
      options: lesson.quiz.options,
      answerSpec: { type: 'choice', answer: lesson.quiz.answer },
      explanation: lesson.quiz.explanation,
      ruleVersion: QUIZ_RULE_VERSION,
    });
  });

  it('보기 배열은 원본과 따로 복사한다', () => {
    const lesson = publish(generate(cMajor), 1);
    const [q] = questionsOf(lesson);
    q!.options.push('x');
    expect(lesson.quiz.options).toHaveLength(4);
  });
});
