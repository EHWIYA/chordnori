import { STEP_KINDS, STEP_TIMES, lessonSchema } from '@chordnori/content-schema';
import type { Lesson } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  FIFTH_NAMES,
  ROOT_NAMES,
  mod12,
  pitchClassOf,
  spellChord,
} from '@chordnori/music-engine';
import type { ChordQuality, PitchClass } from '@chordnori/music-engine';
import {
  QUIZ_RULE_VERSION,
  generate as generateQuestion,
  toLessonQuiz,
} from '@chordnori/quiz-engine';
import type { AnswerSpec } from '@chordnori/quiz-engine';

/** Studio 입력 (S01): 제목·챕터·근음·유형·시각화·방향. */
export type DraftInput = Pick<
  Lesson,
  'id' | 'title' | 'chapter' | 'root' | 'type' | 'visual' | 'dir'
>;

/** 검수·배포 전 초안. 배포본과 같은 모양이고 버전이 없다. */
export type Draft = Omit<Lesson, 'status' | 'version'> & { status: 'draft' };

export interface ValidationError {
  path: string;
  message: string;
}
export type ValidationResult =
  { ok: true; lesson: Lesson } | { ok: false; errors: ValidationError[] };

export interface Scene {
  index: number;
  kind: Lesson['steps'][number]['kind'];
  caption: string;
  notes: number[];
  startMs: number;
  endMs: number;
  /** 0~45000으로 자른 시간. */
  timeMs: number;
  /** 구간 안 진행률 0~1. */
  progress: number;
}

const inputSchema = lessonSchema.pick({
  id: true,
  title: true,
  chapter: true,
  root: true,
  type: true,
  visual: true,
  dir: true,
});

const JOIN = ' · ';
const COUNT_WORD: Record<number, string> = { 3: '세', 4: '네' };
const fifthName = (pc: PitchClass) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;
const circleSequence = (root: PitchClass, dir: 1 | -1, count: number) =>
  Array.from({ length: count }, (_, j) => mod12(root + j * dir * 7));

/** 구간별 소리 개수: 질문 1음, 원리 2음, 이후 전체. */
const notesCount = (stepIndex: number, total: number) =>
  stepIndex === 0 ? 1 : stepIndex === 1 ? 2 : total;

/** 구간 음표의 기준값 (프로토타입 cnNotes와 같은 공식). */
export function expectedNotes(
  l: Pick<Lesson, 'visual' | 'root' | 'type' | 'dir'>,
  stepIndex: number,
): number[] {
  if (l.visual === 'circle') {
    return circleSequence(l.root, l.dir, notesCount(stepIndex, 3)).map((pc) => 60 + pc);
  }
  const formula = CHORD_FORMULAS[l.type as ChordQuality];
  return formula.slice(0, notesCount(stepIndex, formula.length)).map((i) => 60 + l.root + i);
}

function captions(input: DraftInput): string[] {
  if (input.visual === 'circle') {
    const seq = circleSequence(input.root, input.dir, 3).map(fifthName).join(' → ');
    const direction = input.dir === 1 ? '상행' : '하행';
    return [
      `${fifthName(input.root)}에서 완전5도 ${direction}하면 어느 조성으로 이동할까요?`,
      `완전5도 ${direction}은 ${input.dir === 1 ? '+7' : '−7'}반음 이동입니다.`,
      `${seq} 순서로 5도권을 따라가 보세요.`,
      '세 근음의 움직임을 들어보세요.',
      `정리: ${seq}. 이제 퀴즈로 확인해요.`,
    ];
  }
  const r = ROOT_NAMES[input.root]!;
  const quality = input.type as ChordQuality;
  const spelled = spellChord(r, quality).join(JOIN);
  const formula = CHORD_FORMULAS[quality];
  return [
    `${r} ${input.type} 코드의 구성음은 무엇일까요?`,
    `근음 ${r}에 ${formula.join(JOIN)}반음 공식을 적용합니다.`,
    `${spelled}를 건반에서 확인하세요.`,
    `${COUNT_WORD[formula.length]} 음을 함께 울려 코드의 소리를 들어보세요.`,
    `정리: ${r} ${input.type} = ${spelled}. 이제 퀴즈로 확인해요.`,
  ];
}

/** 문자열에서 32비트 seed를 만든다 (FNV-1a). */
function seedOf(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** 규칙 기반으로 대본 5구간·음표·퀴즈를 갖춘 초안을 만든다. 같은 입력이면 같은 초안이다. */
export function generate(input: DraftInput): Draft {
  const i = inputSchema.parse(input);
  const caps = captions(i);
  const concept =
    i.visual === 'circle'
      ? { kind: 'circle-step' as const, root: i.root, dir: i.dir }
      : { kind: 'chord-tones' as const, root: i.root, quality: i.type as ChordQuality };
  return {
    schemaVersion: 1,
    ...i,
    duration: 45,
    steps: STEP_KINDS.map((kind, idx) => ({
      start: STEP_TIMES[idx]!,
      end: STEP_TIMES[idx + 1]!,
      kind,
      caption: caps[idx]!,
      notes: expectedNotes(i, idx),
    })),
    quiz: toLessonQuiz(generateQuestion(concept, seedOf(i.id))),
    status: 'draft',
  };
}

/** 배포본(스냅샷)을 계약 → 음표 공식 순서로 검증한다. */
export function validate(snapshot: unknown): ValidationResult {
  const parsed = lessonSchema.safeParse(snapshot);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((e) => ({ path: e.path.join('.'), message: e.message })),
    };
  }
  const lesson = parsed.data;
  const errors: ValidationError[] = [];
  lesson.steps.forEach((step, i) => {
    const expected = expectedNotes(lesson, i);
    if (JSON.stringify(step.notes) !== JSON.stringify(expected)) {
      errors.push({
        path: `steps.${i}.notes`,
        message: `${i + 1}번째 구간 음표가 공식과 다릅니다 (기대: ${expected.join(',')})`,
      });
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, lesson };
}

/** 초안을 지정한 버전의 배포본으로 만든다. 검증에 실패하면 예외. */
export function publish(draft: Draft, version: number): Lesson {
  const result = validate({ ...draft, version, status: 'published' });
  if (!result.ok) {
    throw new Error(result.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
  }
  return result.lesson;
}

/** 서버에 저장해 채점하는 문제 하나 (questions 테이블 한 행). */
export interface PublishedQuestion {
  sortOrder: number;
  type: 'choice';
  prompt: string;
  options: string[];
  answerSpec: AnswerSpec;
  explanation: string;
  ruleVersion: number;
}

/** 배포본에서 채점용 문제를 뽑는다. schemaVersion 1은 강의 퀴즈 하나다. */
export function questionsOf(lesson: Lesson): PublishedQuestion[] {
  const q = lesson.quiz;
  return [
    {
      sortOrder: 0,
      type: 'choice',
      prompt: q.prompt,
      options: [...q.options],
      answerSpec: { type: 'choice', answer: q.answer },
      explanation: q.explanation,
      ruleVersion: QUIZ_RULE_VERSION,
    },
  ];
}

/** 재생 시간(ms)의 장면. 0~45초로 자르고, 끝에서는 마지막 장면을 유지한다. */
export function sceneAt(snapshot: Pick<Lesson, 'steps'>, timeMs: number): Scene {
  if (!Number.isFinite(timeMs)) throw new RangeError(`시간이 올바르지 않습니다: ${timeMs}`);
  const endMs = STEP_TIMES[STEP_TIMES.length - 1]! * 1000;
  const t = Math.min(Math.max(timeMs, 0), endMs);
  let index = 0;
  for (let i = 0; i < STEP_KINDS.length; i++) if (t >= STEP_TIMES[i]! * 1000) index = i;
  const step = snapshot.steps[index]!;
  const startMs = step.start * 1000;
  const stepEndMs = step.end * 1000;
  return {
    index,
    kind: step.kind,
    caption: step.caption,
    notes: [...step.notes],
    startMs,
    endMs: stepEndMs,
    timeMs: t,
    progress: Math.min(1, (t - startMs) / (stepEndMs - startMs)),
  };
}

export * from './v2.js';
