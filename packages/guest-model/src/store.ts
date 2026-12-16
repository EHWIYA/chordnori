import type { Answer } from '@chordnori/quiz-engine';
import type { ReviewState } from '@chordnori/review-engine';

/** 게스트 기기에 남기는 퀴즈 시도. 로컬 채점이라 신뢰 점수로 쓰지 않는다 (명세 4장). */
export interface AttemptRecord {
  clientAttemptId: string;
  lessonId: string;
  version: number;
  /** 서버 문제 ID. 스키마 1에서 옮긴 기록은 빈 문자열. */
  questionId: string;
  answer: Answer;
  correct: boolean;
  ruleVersion: number;
  explanation: string;
  at: string;
}

export interface ProgressRecord {
  /** `${lessonId}@${version}` — 버전별 진도 (명세 L10). */
  lessonKey: string;
  lessonId: string;
  version: number;
  status: 'started' | 'completed';
  completedAt: string | null;
  updatedAt: string;
}

/** 개념(강의 ID)별 복습 상태. */
export interface ReviewRecord extends ReviewState {
  conceptKey: string;
  lessonId: string;
  version: number;
}

/** 게스트 저장소 계약. 웹은 IndexedDB(Dexie), 테스트는 메모리 구현을 쓴다. */
export interface GuestStore {
  /** fn 안의 읽기·쓰기를 한 트랜잭션으로 묶는다. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  getAttempt(clientAttemptId: string): Promise<AttemptRecord | undefined>;
  addAttempt(a: AttemptRecord): Promise<void>;
  /** 최근 순. */
  listAttempts(limit: number): Promise<AttemptRecord[]>;
  countAttempts(): Promise<{ total: number; correct: number }>;
  /** 그 강의 버전에서 한 번 이상 맞힌 문제 ID (중복 없음). */
  correctQuestionIds(lessonId: string, version: number): Promise<string[]>;
  getProgress(lessonKey: string): Promise<ProgressRecord | undefined>;
  putProgress(p: ProgressRecord): Promise<void>;
  listProgress(): Promise<ProgressRecord[]>;
  getReview(conceptKey: string): Promise<ReviewRecord | undefined>;
  putReview(r: ReviewRecord): Promise<void>;
  listReviews(): Promise<ReviewRecord[]>;
  clear(): Promise<void>;
}
