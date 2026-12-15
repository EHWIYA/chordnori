import type { Lesson } from '@chordnori/content-schema';
import { QUIZ_RULE_VERSION, grade } from '@chordnori/quiz-engine';
import { isDue, transition } from '@chordnori/review-engine';
import type { AttemptRecord, GuestStore, ProgressRecord, ReviewRecord } from './store.js';

/** 같은 clientAttemptId로 다른 답을 보냄 (서버의 409와 같은 규칙). */
export class AttemptConflictError extends Error {
  override name = 'AttemptConflictError';
}

export const lessonKey = (l: Pick<Lesson, 'id' | 'version'>) => `${l.id}@${l.version}`;
/** MVP는 강의 하나가 개념 하나다. */
export const conceptKey = (l: Pick<Lesson, 'id'>) => l.id;

export interface SubmitInput {
  clientAttemptId: string;
  lesson: Lesson;
  choice: number;
  now: Date;
}

export interface SubmitResult {
  correct: boolean;
  explanation: string;
  review: ReviewRecord | null;
}

async function upsertProgress(
  store: GuestStore,
  lesson: Lesson,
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
export function markStarted(store: GuestStore, lesson: Lesson, now: Date): Promise<void> {
  return store.transaction(() => upsertProgress(store, lesson, 'started', now));
}

/**
 * 퀴즈 답 하나를 채점하고 시도·진도·복습을 한 트랜잭션으로 기록한다.
 * 같은 clientAttemptId·같은 답은 처음 결과를 돌려주고, 다른 답은 AttemptConflictError.
 */
export function submitAnswer(store: GuestStore, input: SubmitInput): Promise<SubmitResult> {
  const { clientAttemptId, lesson, choice, now } = input;
  return store.transaction(async () => {
    const prev = await store.getAttempt(clientAttemptId);
    if (prev) {
      if (
        prev.choice !== choice ||
        prev.lessonId !== lesson.id ||
        prev.version !== lesson.version
      ) {
        throw new AttemptConflictError(`이미 다른 답으로 제출한 시도입니다: ${clientAttemptId}`);
      }
      return {
        correct: prev.correct,
        explanation: prev.explanation,
        review: (await store.getReview(conceptKey(lesson))) ?? null,
      };
    }

    const result = grade(
      {
        questionId: lessonKey(lesson),
        version: lesson.version,
        ruleVersion: QUIZ_RULE_VERSION,
        answerSpec: { type: 'choice', answer: lesson.quiz.answer },
        explanation: lesson.quiz.explanation,
      },
      { type: 'choice', index: choice },
    );

    await store.addAttempt({
      clientAttemptId,
      lessonId: lesson.id,
      version: lesson.version,
      choice,
      correct: result.correct,
      ruleVersion: result.ruleVersion,
      explanation: result.explanation,
      at: now.toISOString(),
    } satisfies AttemptRecord);

    if (result.correct) await upsertProgress(store, lesson, 'completed', now);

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
