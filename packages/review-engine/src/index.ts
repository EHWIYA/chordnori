/** 정답 후 다음 복습까지 간격(일). stage 0→1은 1일, …, 4→5는 30일. */
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;
/** 가장 높은 stage. stage 5에서 한 번 더 맞히면(6번째 성공) 종료한다. */
export const MAX_STAGE = 5;

const DAY_MS = 86_400_000;

/** 사용자·개념별 복습 상태. 시각은 모두 UTC ISO 문자열이다. */
export interface ReviewState {
  /** 마지막 오답 이후 연속 정답 수 (0..5). */
  stage: number;
  /** 다음 복습 예정 시각. 종료되면 null. */
  dueAt: string | null;
  wrongCount: number;
  completed: boolean;
  /** 마지막으로 반영한 시도 ID. 같은 ID의 재전송은 무시한다. */
  lastAttemptId: string;
  updatedAt: string;
}

export interface ReviewAttempt {
  attemptId: string;
  correct: boolean;
}

function assertValidInput(item: ReviewState | null, attempt: ReviewAttempt, now: Date): void {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new RangeError('now는 유효한 Date여야 합니다');
  }
  if (typeof attempt.attemptId !== 'string' || attempt.attemptId.length === 0) {
    throw new RangeError('attemptId가 필요합니다');
  }
  if (item && (!Number.isInteger(item.stage) || item.stage < 0 || item.stage > MAX_STAGE)) {
    throw new RangeError(`stage는 0~${MAX_STAGE} 정수여야 합니다: ${item.stage}`);
  }
}

/**
 * 채점 결과 하나를 복습 상태에 반영한다 (명세 L09).
 * - 오답: stage 0, 즉시 복습. 복습 기록이 없으면 새로 만든다.
 * - 정답: 1/3/7/14/30일 뒤로 미루고, stage 5에서 맞히면 종료한다.
 * - 예정 시각 전 정답은 단계를 바꾸지 않는다 (한 강의 여러 문제를 연달아 맞혀도 한 단계).
 * - 복습 기록이 없는데 맞히면 복습 대상이 아니므로 null.
 * - 직전과 같은 attemptId는 무시하고 기존 상태를 그대로 돌려준다.
 */
export function transition(
  item: ReviewState | null,
  attempt: ReviewAttempt,
  now: Date,
): ReviewState | null {
  assertValidInput(item, attempt, now);
  if (item && item.lastAttemptId === attempt.attemptId) return item;

  const nowIso = now.toISOString();
  const base = { lastAttemptId: attempt.attemptId, updatedAt: nowIso };

  if (!attempt.correct) {
    return {
      ...base,
      stage: 0,
      dueAt: nowIso,
      wrongCount: (item?.wrongCount ?? 0) + 1,
      completed: false,
    };
  }
  if (!item) return null;
  if (item.completed) return { ...item, ...base };
  // 예정 시각 전 정답은 간격을 채우지 않았으므로 단계를 올리지 않는다
  if (item.dueAt !== null && Date.parse(item.dueAt) > now.getTime()) return { ...item, ...base };
  if (item.stage === MAX_STAGE) {
    return { ...item, ...base, completed: true, dueAt: null };
  }
  const days = REVIEW_INTERVAL_DAYS[item.stage]!;
  return {
    ...item,
    ...base,
    stage: item.stage + 1,
    dueAt: new Date(now.getTime() + days * DAY_MS).toISOString(),
  };
}

/** 복습할 차례인지: 종료되지 않았고 예정 시각이 지났다. */
export function isDue(item: ReviewState, now: Date): boolean {
  return !item.completed && item.dueAt !== null && Date.parse(item.dueAt) <= now.getTime();
}
