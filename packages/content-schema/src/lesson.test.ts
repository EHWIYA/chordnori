import { describe, expect, it } from 'vitest';
import {
  CHAPTER_TITLES,
  MAX_PAYLOAD_BYTES,
  draftSchema,
  STEP_KINDS,
  STEP_TIMES,
  lessonSchema,
  parseLessonJson,
  publicLessonSchema,
  toPublicLesson,
  utf8ByteLength,
} from './index.js';
import type { Lesson } from './index.js';

/** 가짜 샘플: C Major 피아노 강의 (프로토타입 공식으로 만든 notes). */
function sample(): Lesson {
  const notes = [[60], [60, 64], [60, 64, 67], [60, 64, 67], [60, 64, 67]];
  return {
    schemaVersion: 1,
    id: 'sample-c-major_01',
    title: 'C 메이저 코드',
    chapter: 1,
    root: 0,
    type: 'Major',
    visual: 'piano',
    dir: 1,
    duration: 45,
    steps: STEP_KINDS.map((kind, i) => ({
      start: STEP_TIMES[i]!,
      end: STEP_TIMES[i + 1]!,
      kind,
      caption: `${kind} 구간 설명`,
      notes: notes[i]!,
    })),
    quiz: {
      prompt: 'C Major의 구성음은?',
      options: ['C · E · G', 'C · E♭ · G', 'C · E♭ · G♭', 'C · E · G♯'],
      answer: 0,
      explanation: '반음 공식 0, 4, 7에 따라 C · E · G입니다.',
    },
    version: 1,
    status: 'published',
  };
}

type Mutator = (l: Record<string, unknown> & Lesson) => void;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const invalid = (mutate: Mutator) => {
  const l = clone(sample()) as Record<string, unknown> & Lesson;
  mutate(l);
  return lessonSchema.safeParse(l).success;
};

describe('lessonSchema (schemaVersion 1, 프로토타입 cnValidate와 같은 규칙)', () => {
  it('타임라인 경계와 구간 종류는 명세 4장과 같다', () => {
    expect(STEP_TIMES).toEqual([0, 5, 15, 30, 40, 45]);
    expect(STEP_KINDS).toEqual(['질문', '원리', '시각화', '소리', '정리']);
  });

  it('올바른 샘플을 그대로 통과시킨다', () => {
    expect(lessonSchema.parse(sample())).toEqual(sample());
  });

  it('모르는 필드는 버린다', () => {
    const parsed = lessonSchema.parse({ ...sample(), extra: 'x' });
    expect(parsed).not.toHaveProperty('extra');
  });

  it('검증 결과의 키 순서는 프로토타입 cnValidate 출력과 같다', () => {
    expect(Object.keys(lessonSchema.parse(sample()))).toEqual([
      'schemaVersion',
      'id',
      'title',
      'chapter',
      'root',
      'type',
      'visual',
      'dir',
      'duration',
      'steps',
      'quiz',
      'version',
      'status',
    ]);
  });

  const cases: [string, Mutator][] = [
    ['schemaVersion 2', (l) => (l.schemaVersion = 2 as 1)],
    ['배포 전(draft) 상태', (l) => (l.status = 'draft' as 'published')],
    ['version 0', (l) => (l.version = 0)],
    ['version 소수', (l) => (l.version = 1.5)],
    ['version 상한 초과', (l) => (l.version = 2_147_483_648)],
    ['id 공백 포함', (l) => (l.id = 'a b')],
    ['id 한글', (l) => (l.id = '강의1')],
    ['id 101자', (l) => (l.id = 'a'.repeat(101))],
    ['id 빈 문자열', (l) => (l.id = '')],
    ['title 공백만', (l) => (l.title = '   ')],
    ['title 121자', (l) => (l.title = '가'.repeat(121))],
    ['chapter 6', (l) => (l.chapter = 6)],
    ['root 12', (l) => (l.root = 12)],
    ['root 소수', (l) => (l.root = 1.5)],
    ['type sus4', (l) => (l.type = 'sus4' as 'Major')],
    ['type ASCII m7b5', (l) => (l.type = 'm7b5' as 'Major')],
    ['visual guitar', (l) => (l.visual = 'guitar' as 'piano')],
    ['dir 0', (l) => (l.dir = 0 as 1)],
    ['duration 30', (l) => (l.duration = 30 as 45)],
    ['구간 4개', (l) => l.steps.pop()],
    ['구간 6개', (l) => l.steps.push(clone(l.steps[4]!))],
    ['구간 경계 어긋남', (l) => (l.steps[1]!.start = 6)],
    ['구간 종류 순서 어긋남', (l) => (l.steps[0]!.kind = '원리')],
    ['자막 501자', (l) => (l.steps[0]!.caption = '가'.repeat(501))],
    ['자막 공백만', (l) => (l.steps[0]!.caption = ' ')],
    ['MIDI 128', (l) => (l.steps[0]!.notes = [128])],
    ['MIDI 음수', (l) => (l.steps[0]!.notes = [-1])],
    ['MIDI 소수', (l) => (l.steps[0]!.notes = [60.5])],
    ['notes 빈 배열', (l) => (l.steps[0]!.notes = [])],
    ['보기 3개', (l) => l.quiz.options.pop()],
    ['보기 중복', (l) => (l.quiz.options[1] = l.quiz.options[0]!)],
    ['보기 161자', (l) => (l.quiz.options[0] = '가'.repeat(161))],
    ['정답 4', (l) => (l.quiz.answer = 4)],
    ['질문 301자', (l) => (l.quiz.prompt = '가'.repeat(301))],
    ['해설 공백만', (l) => (l.quiz.explanation = '  ')],
    ['quiz 없음', (l) => delete (l as Record<string, unknown>).quiz],
  ];

  it.each(cases)('거부: %s', (_, mutate) => {
    expect(invalid(mutate)).toBe(false);
  });
});

describe('parseLessonJson', () => {
  it('JSON 문자열을 검증해 돌려준다', () => {
    expect(parseLessonJson(JSON.stringify(sample()))).toEqual(sample());
  });

  it('UTF-8 바이트 수를 센다', () => {
    expect(utf8ByteLength('a')).toBe(1);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('가')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
    expect(utf8ByteLength('♯가a')).toBe(7);
  });

  it('128KB를 넘는 payload는 글자 수가 아니라 바이트 수로 파싱 전에 거부한다', () => {
    expect(MAX_PAYLOAD_BYTES).toBe(128 * 1024);
    const big = JSON.stringify({ ...sample(), pad: '가'.repeat(50_000) });
    expect(big.length).toBeLessThan(MAX_PAYLOAD_BYTES);
    expect(() => parseLessonJson(big)).toThrow(/128KB/);
  });

  it('JSON 문법 오류와 계약 위반을 거부한다', () => {
    expect(() => parseLessonJson('{')).toThrow();
    expect(() => parseLessonJson(JSON.stringify({ ...sample(), status: 'draft' }))).toThrow();
  });
});

describe('공개 DTO (정답·해설 제외)', () => {
  it('toPublicLesson은 정답과 해설을 뺀다', () => {
    const pub = toPublicLesson(sample());
    expect(pub.quiz).toEqual({ prompt: sample().quiz.prompt, options: sample().quiz.options });
    expect(pub.quiz).not.toHaveProperty('answer');
    expect(pub.quiz).not.toHaveProperty('explanation');
    expect(publicLessonSchema.parse(pub)).toEqual(pub);
  });

  it('공개 스키마는 정답이 섞인 응답을 거부한다', () => {
    expect(publicLessonSchema.safeParse(sample()).success).toBe(false);
  });
});
describe('draftSchema (Studio 초안)', () => {
  const draft = () => {
    const { version: _v, status: _s, ...rest } = sample();
    return { ...rest, status: 'draft' as const };
  };

  it('버전 없이 status draft인 초안을 통과시킨다', () => {
    expect(draftSchema.parse(draft())).toEqual(draft());
  });

  it('배포본 상태나 잘못된 구간은 초안에서도 거부한다', () => {
    expect(draftSchema.safeParse({ ...draft(), status: 'published' }).success).toBe(false);
    const bad = clone(draft());
    bad.steps[2]!.kind = '원리';
    expect(draftSchema.safeParse(bad).success).toBe(false);
  });
});

describe('CHAPTER_TITLES', () => {
  it('chapter 0~5에 대응하는 6개 이름이다', () => {
    expect(CHAPTER_TITLES).toHaveLength(6);
    expect(CHAPTER_TITLES[0]).toBe('음악 기초');
    expect(CHAPTER_TITLES[5]).toBe('코드 진행');
  });
});
