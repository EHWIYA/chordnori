import type { Answer } from '@chordnori/quiz-engine';
import { isDue, transition } from '@chordnori/review-engine';
import type { AttemptRecord, GuestStore, ProgressRecord, ReviewRecord } from './store.js';

/** 같은 clientAttemptId로 다른 답을 보냄 (서버의 409와 같은 규칙). */
export class AttemptConflictError extends Error {
  override name = 'AttemptConflictError';
}

/** 강의 버전 식별자. 공개 강의 요약(id·version)이면 된다. */
export interface LessonRef {
  id: string;
  version: number;
}

export const lessonKey = (l: LessonRef) => `${l.id}@${l.version}`;
/** MVP는 강의 하나가 개념 하나다. */
export const conceptKey = (l: Pick<LessonRef, 'id'>) => l.id;

/** 서버 채점 결과 (게스트는 /guest/grade, 정답은 서버에만 있다). */
export interface Graded {
  correct: boolean;
  explanation: string;
  ruleVersion: number;
}

export interface SubmitInput {
  clientAttemptId: string;
  lesson: LessonRef;
  questionId: string;
  answer: Answer;
  /** 그 강의 버전의 문제 수. 모두 한 번 이상 맞히면 완료 (서버와 같은 규칙). */
  totalQuestions: number;
  now: Date;
  /** 채점 요청. 같은 시도를 이미 기록했으면 부르지 않는다. */
  grade: () => Promise<Graded>;
}

export interface SubmitResult {
  correct: boolean;
  explanation: string;
  review: ReviewRecord | null;
}

async function upsertProgress(
  store: GuestStore,
  lesson: LessonRef,
  status: ProgressRecord['status'],
  now: Date,
): Promise<void> {
  const key = lessonKey(lesson);
  const prev = await store.getProgress(key);
  if (prev?.status === 'completed') return; // 진도는 되돌리지 않는다
  await store.putProgress({
    lessonKey: key,
    lessonId: lesson.id,
    version: lesson.version,
    status,
    completedAt: status === 'completed' ? now.toISOString() : null,
    updatedAt: now.toISOString(),
  });
}

/** 강의를 재생하기 시작함. */
export function markStarted(store: GuestStore, lesson: LessonRef, now: Date): Promise<void> {
  return store.transaction(() => upsertProgress(store, lesson, 'started', now));
}

/** 키 순서를 고정한 JSON (같은 답인지 비교). */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

function assertAnswer(a: unknown): asserts a is Answer {
  const t = (a as { type?: unknown } | null)?.type;
  if (t !== 'choice' && t !== 'ox' && t !== 'pitch-set' && t !== 'bass') {
    throw new RangeError('답 형식이 올바르지 않습니다');
  }
}

async function replay(
  store: GuestStore,
  prev: AttemptRecord,
  input: Pick<SubmitInput, 'clientAttemptId' | 'lesson' | 'questionId' | 'answer'>,
): Promise<SubmitResult> {
  const { lesson } = input;
  if (
    prev.questionId !== input.questionId ||
    stableJson(prev.answer) !== stableJson(input.answer) ||
    prev.lessonId !== lesson.id ||
    prev.version !== lesson.version
  ) {
    throw new AttemptConflictError(`이미 다른 답으로 제출한 시도입니다: ${input.clientAttemptId}`);
  }
  return {
    correct: prev.correct,
    explanation: prev.explanation,
    review: (await store.getReview(conceptKey(lesson))) ?? null,
  };
}

/**
 * 퀴즈 문제 하나의 답을 서버에서 채점받고, 시도·진도·복습을 한 트랜잭션으로 기록한다.
 * 같은 clientAttemptId·같은 답은 처음 결과를 돌려주고(다시 채점하지 않음), 다른 답은 AttemptConflictError.
 * 채점은 네트워크라 IndexedDB 트랜잭션 밖에서 하고, 기록할 때 한 번 더 중복을 확인한다.
 */
export async function submitAnswer(store: GuestStore, input: SubmitInput): Promise<SubmitResult> {
  const { clientAttemptId, lesson, questionId, answer, totalQuestions, now } = input;
  assertAnswer(answer);
  if (!questionId) throw new RangeError('문제 ID가 필요합니다');
  if (!Number.isInteger(totalQuestions) || totalQuestions < 1) {
    throw new RangeError('문제 수는 1 이상이어야 합니다');
  }
  const prev = await store.getAttempt(clientAttemptId);
  if (prev) return replay(store, prev, input);

  const result = await input.grade();

  return store.transaction(async () => {
    const raced = await store.getAttempt(clientAttemptId);
    if (raced) return replay(store, raced, input);

    await store.addAttempt({
      clientAttemptId,
      lessonId: lesson.id,
      version: lesson.version,
      questionId,
      answer,
      correct: result.correct,
      ruleVersion: result.ruleVersion,
      explanation: result.explanation,
      at: now.toISOString(),
    } satisfies AttemptRecord);

    const solved = await store.correctQuestionIds(lesson.id, lesson.version);
    await upsertProgress(
      store,
      lesson,
      solved.length >= totalQuestions ? 'completed' : 'started',
      now,
    );

    const key = conceptKey(lesson);
    const prevReview = await store.getReview(key);
    const next = transition(
      prevReview ?? null,
      { attemptId: clientAttemptId, correct: result.correct },
      now,
    );
    let review: ReviewRecord | null = null;
    if (next) {
      review = { ...next, conceptKey: key, lessonId: lesson.id, version: lesson.version };
      await store.putReview(review);
    }
    return { correct: result.correct, explanation: result.explanation, review };
  });
}

export interface Summary {
  completed: number;
  attempts: number;
  /** 정답률 % (반올림). */
  accuracy: number;
  /** 종료되지 않은 복습 항목 수. */
  activeReviews: number;
  /** 지금 복습할 차례인 항목 수. */
  dueReviews: number;
  lastLessonId: string | null;
}

export async function summary(store: GuestStore, now: Date): Promise<Summary> {
  const [progress, counts, reviews] = await Promise.all([
    store.listProgress(),
    store.countAttempts(),
    store.listReviews(),
  ]);
  const completedIds = new Set(
    progress.filter((p) => p.status === 'completed').map((p) => p.lessonId),
  );
  const last = [...progress].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const active = reviews.filter((r) => !r.completed);
  return {
    completed: completedIds.size,
    attempts: counts.total,
    accuracy: counts.total ? Math.round((counts.correct / counts.total) * 100) : 0,
    activeReviews: active.length,
    dueReviews: active.filter((r) => isDue(r, now)).length,
    lastLessonId: last?.lessonId ?? null,
  };
}
