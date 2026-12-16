import type { AttemptRecord, ProgressRecord, ReviewRecord } from '@chordnori/guest-model';

/** SQLite 행 ↔ 게스트 기록 (불리언은 0/1). */
export interface AttemptRow {
  client_attempt_id: string;
  lesson_id: string;
  version: number;
  choice: number;
  correct: number;
  rule_version: number;
  explanation: string;
  at: string;
}
export interface ProgressRow {
  lesson_key: string;
  lesson_id: string;
  version: number;
  status: string;
  completed_at: string | null;
  updated_at: string;
}
export interface ReviewRow {
  concept_key: string;
  lesson_id: string;
  version: number;
  stage: number;
  due_at: string | null;
  wrong_count: number;
  completed: number;
  last_attempt_id: string;
  updated_at: string;
}

export const SCHEMA_VERSION = 1;
export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS attempts (
  client_attempt_id TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL, version INTEGER NOT NULL, choice INTEGER NOT NULL,
  correct INTEGER NOT NULL, rule_version INTEGER NOT NULL, explanation TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_at ON attempts (at);
CREATE TABLE IF NOT EXISTS progress (
  lesson_key TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL,
  completed_at TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  concept_key TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL, version INTEGER NOT NULL, stage INTEGER NOT NULL, due_at TEXT,
  wrong_count INTEGER NOT NULL, completed INTEGER NOT NULL, last_attempt_id TEXT NOT NULL, updated_at TEXT NOT NULL
);
PRAGMA user_version = ${SCHEMA_VERSION};
`;

export const attemptFromRow = (r: AttemptRow): AttemptRecord => ({
  clientAttemptId: r.client_attempt_id,
  lessonId: r.lesson_id,
  version: r.version,
  choice: r.choice,
  correct: r.correct === 1,
  ruleVersion: r.rule_version,
  explanation: r.explanation,
  at: r.at,
});
export const attemptToRow = (a: AttemptRecord): AttemptRow => ({
  client_attempt_id: a.clientAttemptId,
  lesson_id: a.lessonId,
  version: a.version,
  choice: a.choice,
  correct: a.correct ? 1 : 0,
  rule_version: a.ruleVersion,
  explanation: a.explanation,
  at: a.at,
});

export const progressFromRow = (r: ProgressRow): ProgressRecord => ({
  lessonKey: r.lesson_key,
  lessonId: r.lesson_id,
  version: r.version,
  status: r.status === 'completed' ? 'completed' : 'started',
  completedAt: r.completed_at,
  updatedAt: r.updated_at,
});
export const progressToRow = (p: ProgressRecord): ProgressRow => ({
  lesson_key: p.lessonKey,
  lesson_id: p.lessonId,
  version: p.version,
  status: p.status,
  completed_at: p.completedAt,
  updated_at: p.updatedAt,
});

export const reviewFromRow = (r: ReviewRow): ReviewRecord => ({
  conceptKey: r.concept_key,
  lessonId: r.lesson_id,
  version: r.version,
  stage: r.stage,
  dueAt: r.due_at,
  wrongCount: r.wrong_count,
  completed: r.completed === 1,
  lastAttemptId: r.last_attempt_id,
  updatedAt: r.updated_at,
});
export const reviewToRow = (r: ReviewRecord): ReviewRow => ({
  concept_key: r.conceptKey,
  lesson_id: r.lessonId,
  version: r.version,
  stage: r.stage,
  due_at: r.dueAt,
  wrong_count: r.wrongCount,
  completed: r.completed ? 1 : 0,
  last_attempt_id: r.lastAttemptId,
  updated_at: r.updatedAt,
});

/** `INSERT ... VALUES ($a, $b)` 용 이름 붙은 매개변수. */
export function named(row: object): Record<string, string | number | null> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [`$${k}`, v as string | number | null]),
  );
}
export const insertSql = (table: string, row: object, mode: 'INSERT' | 'INSERT OR REPLACE') => {
  const cols = Object.keys(row);
  return `${mode} INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => `$${c}`).join(', ')})`;
};
