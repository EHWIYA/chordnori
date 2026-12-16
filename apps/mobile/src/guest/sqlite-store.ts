import type {
  AttemptRecord,
  GuestStore,
  ProgressRecord,
  ReviewRecord,
} from '@chordnori/guest-model';
import { openDatabaseAsync } from 'expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  attemptFromRow,
  attemptToRow,
  insertSql,
  migrationSql,
  named,
  progressFromRow,
  progressToRow,
  reviewFromRow,
  reviewToRow,
} from './rows';
import type { AttemptRow, ProgressRow, ReviewRow } from './rows';

/** 게스트 기록 (Expo SQLite). 트랜잭션은 한 번에 하나씩 돌도록 직접 줄 세운다. */
export class SqliteStore implements GuestStore {
  private readonly db: Promise<SQLiteDatabase>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(name = 'chordnori-guest.db') {
    this.db = openDatabaseAsync(name).then(async (db) => {
      // journal_mode는 트랜잭션 안에서 바꿀 수 없어 먼저 설정한다
      await db.execAsync('PRAGMA journal_mode = WAL;');
      const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      const sql = migrationSql(row?.user_version ?? 0);
      if (sql) await db.withTransactionAsync(() => db.execAsync(sql));
      return db;
    });
  }

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    const run = async () => {
      const db = await this.db;
      let out: T | undefined;
      await db.withTransactionAsync(async () => {
        out = await fn();
      });
      return out as T;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  async getAttempt(id: string) {
    const r = await (
      await this.db
    ).getFirstAsync<AttemptRow>('SELECT * FROM attempts WHERE client_attempt_id = ?', id);
    return r ? attemptFromRow(r) : undefined;
  }
  async addAttempt(a: AttemptRecord) {
    const row = attemptToRow(a);
    await (await this.db).runAsync(insertSql('attempts', row, 'INSERT'), named(row));
  }
  async listAttempts(limit: number) {
    const rows = await (
      await this.db
    ).getAllAsync<AttemptRow>('SELECT * FROM attempts ORDER BY at DESC LIMIT ?', limit);
    return rows.map(attemptFromRow);
  }
  async countAttempts() {
    const r = await (
      await this.db
    ).getFirstAsync<{ total: number; correct: number | null }>(
      'SELECT COUNT(*) AS total, SUM(correct) AS correct FROM attempts',
    );
    return { total: r?.total ?? 0, correct: r?.correct ?? 0 };
  }
  async correctQuestionIds(lessonId: string, version: number) {
    const rows = await (
      await this.db
    ).getAllAsync<{ question_id: string }>(
      "SELECT DISTINCT question_id FROM attempts WHERE lesson_id = ? AND version = ? AND correct = 1 AND question_id <> ''",
      lessonId,
      version,
    );
    return rows.map((r) => r.question_id);
  }
  async getProgress(key: string) {
    const r = await (
      await this.db
    ).getFirstAsync<ProgressRow>('SELECT * FROM progress WHERE lesson_key = ?', key);
    return r ? progressFromRow(r) : undefined;
  }
  async putProgress(p: ProgressRecord) {
    const row = progressToRow(p);
    await (await this.db).runAsync(insertSql('progress', row, 'INSERT OR REPLACE'), named(row));
  }
  async listProgress() {
    return (await (await this.db).getAllAsync<ProgressRow>('SELECT * FROM progress')).map(
      progressFromRow,
    );
  }
  async getReview(key: string) {
    const r = await (
      await this.db
    ).getFirstAsync<ReviewRow>('SELECT * FROM reviews WHERE concept_key = ?', key);
    return r ? reviewFromRow(r) : undefined;
  }
  async putReview(r: ReviewRecord) {
    const row = reviewToRow(r);
    await (await this.db).runAsync(insertSql('reviews', row, 'INSERT OR REPLACE'), named(row));
  }
  async listReviews() {
    return (await (await this.db).getAllAsync<ReviewRow>('SELECT * FROM reviews')).map(
      reviewFromRow,
    );
  }
  async clear() {
    await (
      await this.db
    ).execAsync('DELETE FROM attempts; DELETE FROM progress; DELETE FROM reviews;');
  }
}
