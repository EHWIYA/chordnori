import {
  CHORD_FORMULAS,
  FIFTH_NAMES,
  ROOT_NAMES,
  assertPitchClass,
  chord,
  circleNext,
  isChordQuality,
  mod12,
  pitchClassOf,
  spellChord,
} from '@chordnori/music-engine';
import type { ChordQuality, CircleDirection, PitchClass } from '@chordnori/music-engine';

/**
 * 문제 생성·채점 규칙 버전. 규칙이 바뀌면 올리고, 채점 결과와 함께 저장한다.
 * - v1: 구성음 보기를 8종에서 무작위로 고름 (음 개수로 오답 제거 가능)
 * - v2: 구성음 보기는 정답과 음 개수가 같은 코드만 (3화음 4종 / 4화음 4종)
 */
export const QUIZ_RULE_VERSION = 2;

export type Concept =
  | { kind: 'chord-tones'; root: PitchClass; quality: ChordQuality }
  | { kind: 'circle-step'; root: PitchClass; dir: CircleDirection }
  | { kind: 'inversion-bass'; root: PitchClass; quality: ChordQuality; inversion: number };

export type AnswerSpec =
  | { type: 'choice'; answer: number }
  | { type: 'ox'; answer: boolean }
  | { type: 'pitch-set'; pitchClasses: PitchClass[] }
  | { type: 'bass'; pitchClass: PitchClass };

export type Answer =
  | { type: 'choice'; index: number }
  | { type: 'ox'; value: boolean }
  | { type: 'pitch-set'; notes: number[] }
  | { type: 'bass'; note: number };

export interface GeneratedQuestion {
  concept: Concept;
  type: 'choice';
  prompt: string;
  options: string[];
  answerSpec: AnswerSpec;
  explanation: string;
  ruleVersion: number;
}

/** 채점에 필요한 문제 버전 정보 (서버 저장본). */
export interface GradableQuestion {
  questionId: string;
  version: number;
  ruleVersion: number;
  answerSpec: AnswerSpec;
  explanation: string;
}

export interface GradeResult {
  questionId: string;
  questionVersion: number;
  ruleVersion: number;
  correct: boolean;
  explanation: string;
}

/** 답의 형식이 문제와 맞지 않거나 값이 잘못됨 (API에서는 400). */
export class InvalidAnswerError extends Error {
  override name = 'InvalidAnswerError';
}

const TONE_NAMES = ['근음', '3음', '5음', '7음'] as const;
const JOIN = ' · ';

/** 결정적 의사난수 (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const fifthName = (pc: PitchClass) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

function assertQuality(q: ChordQuality): void {
  if (!isChordQuality(q)) throw new RangeError(`지원하지 않는 코드 종류입니다: ${q}`);
}

function build(
  concept: Concept,
  prompt: string,
  correct: string,
  distractors: string[],
  explanation: string,
  next: () => number,
): GeneratedQuestion {
  const options = shuffle([correct, ...distractors], next);
  return {
    concept,
    type: 'choice',
    prompt,
    options,
    answerSpec: { type: 'choice', answer: options.indexOf(correct) },
    explanation,
    ruleVersion: QUIZ_RULE_VERSION,
  };
}

/** 개념과 seed로 4지선다 문제를 만든다. 같은 입력은 항상 같은 문제다. */
export function generate(concept: Concept, seed: number): GeneratedQuestion {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError(`seed는 0~2^32-1 정수여야 합니다: ${seed}`);
  }
  assertPitchClass(concept.root);
  const next = rng(seed);
  const rootName = ROOT_NAMES[concept.root]!;

  switch (concept.kind) {
    case 'chord-tones': {
      assertQuality(concept.quality);
      const spelled = (q: ChordQuality) => spellChord(rootName, q).join(JOIN);
      const size = CHORD_FORMULAS[concept.quality].length;
      const others = (Object.keys(CHORD_FORMULAS) as ChordQuality[]).filter(
        (q) => q !== concept.quality && CHORD_FORMULAS[q].length === size,
      );
      const formula = CHORD_FORMULAS[concept.quality].join(', ');
      return build(
        concept,
        `${rootName} ${concept.quality}의 구성음은?`,
        spelled(concept.quality),
        shuffle(others, next).slice(0, 3).map(spelled),
        `반음 공식 ${formula}에 따라 ${spelled(concept.quality)}입니다.`,
        next,
      );
    }
    case 'circle-step': {
      const correct = fifthName(circleNext(concept.root, concept.dir));
      const distractors = [
        mod12(concept.root - concept.dir * 7),
        mod12(concept.root + 2),
        mod12(concept.root + 1),
      ].map(fifthName);
      const label = concept.dir === 1 ? '상행' : '하행';
      return build(
        concept,
        `${fifthName(concept.root)}에서 완전5도 ${label}하면?`,
        correct,
        distractors,
        `${concept.dir === 1 ? '+7' : '−7'}반음 이동하므로 ${correct}입니다.`,
        next,
      );
    }
    case 'inversion-bass': {
      assertQuality(concept.quality);
      const voicing = chord(concept.root, concept.quality, concept.inversion);
      const tones = spellChord(rootName, concept.quality);
      const correct = tones[concept.inversion]!;
      const distractors = tones.filter((_, i) => i !== concept.inversion);
      if (distractors.length < 3) {
        const chordPcs = new Set(voicing.midi.map(mod12));
        const outside = ROOT_NAMES.filter((n) => !chordPcs.has(pitchClassOf(n)));
        distractors.push(shuffle(outside, next)[0]!);
      }
      const form = concept.inversion === 0 ? '기본형' : `${concept.inversion}전위`;
      return build(
        concept,
        `${rootName} ${concept.quality} ${form}의 최저음은?`,
        correct,
        distractors,
        `${form}${concept.inversion === 0 ? '은' : '는'} ${TONE_NAMES[concept.inversion]} ${correct}가 맨 아래에 오는 형태입니다.`,
        next,
      );
    }
    default:
      throw new RangeError(`지원하지 않는 개념입니다: ${JSON.stringify(concept)}`);
  }
}

/** 강의 payload(content-schema)의 quiz 형태로 바꾼다. */
export function toLessonQuiz(q: GeneratedQuestion) {
  if (q.answerSpec.type !== 'choice') throw new RangeError('객관식 문제만 강의 퀴즈가 됩니다');
  return {
    prompt: q.prompt,
    options: [...q.options],
    answer: q.answerSpec.answer,
    explanation: q.explanation,
  };
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

function invalid(message: string): never {
  throw new InvalidAnswerError(message);
}

function isCorrect(spec: AnswerSpec, answer: unknown): boolean {
  if (typeof answer !== 'object' || answer === null) invalid('답이 없습니다');
  const a = answer as Record<string, unknown>;
  if (a.type !== spec.type) invalid(`답 형식이 다릅니다: ${String(a.type)} ≠ ${spec.type}`);

  switch (spec.type) {
    case 'choice':
      if (!isInt(a.index, 0, 3)) invalid('보기 번호는 0~3이어야 합니다');
      return a.index === spec.answer;
    case 'ox':
      if (typeof a.value !== 'boolean') invalid('OX 답은 true/false여야 합니다');
      return a.value === spec.answer;
    case 'pitch-set': {
      const notes = a.notes;
      if (!Array.isArray(notes) || notes.length === 0 || !notes.every((n) => isInt(n, 0, 127))) {
        invalid('구성음은 0~127 정수 1개 이상이어야 합니다');
      }
      const given = new Set((notes as number[]).map(mod12));
      const expected = new Set(spec.pitchClasses.map(mod12));
      return given.size === expected.size && [...given].every((pc) => expected.has(pc));
    }
    case 'bass':
      if (!isInt(a.note, 0, 127)) invalid('최저음은 0~127 정수여야 합니다');
      return mod12(a.note as number) === mod12(spec.pitchClass);
  }
}

/** 저장된 문제 버전으로 답을 채점한다. 객관식은 번호, 구성음은 집합, 전위는 최저음을 비교한다. */
export function grade(questionVersion: GradableQuestion, answer: unknown): GradeResult {
  return {
    questionId: questionVersion.questionId,
    questionVersion: questionVersion.version,
    ruleVersion: questionVersion.ruleVersion,
    correct: isCorrect(questionVersion.answerSpec, answer),
    explanation: questionVersion.explanation,
  };
}
