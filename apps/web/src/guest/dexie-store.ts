import Dexie from 'dexie';
import type { Table } from 'dexie';
import type {
  AttemptRecord,
  GuestStore,
  ProgressRecord,
  ReviewRecord,
} from '@chordnori/guest-model';

/** 게스트 IndexedDB. 스키마를 바꾸면 version을 올리고 upgrade를 쓴다. */
class GuestDb extends Dexie {
  attempts!: Table<AttemptRecord, string>;
  progress!: Table<ProgressRecord, string>;
  reviews!: Table<ReviewRecord, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      attempts: '&clientAttemptId, at',
      progress: '&lessonKey, updatedAt',
      reviews: '&conceptKey, dueAt',
    });
    // 2: 강의마다 여러 문제 — 시도에 문제 ID와 답(JSON)을 남긴다. 1의 보기 번호는 객관식 답으로 옮긴다.
    this.version(2)
      .stores({
        attempts: '&clientAttemptId, at, [lessonId+version]',
        progress: '&lessonKey, updatedAt',
        reviews: '&conceptKey, dueAt',
      })
      .upgrade((tx) =>
        tx
          .table('attempts')
          .toCollection()
          .modify((a: Record<string, unknown>) => {
            if (a.answer === undefined) {
              a.answer = { type: 'choice', index: a.choice };
              a.questionId = '';
              delete a.choice;
            }
          }),
      );
  }
}

export class DexieStore implements GuestStore {
  private readonly db: GuestDb;

  constructor(name = 'chordnori-guest') {
    this.db = new GuestDb(name);
  }

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    const { attempts, progress, reviews } = this.db;
    return this.db.transaction('rw', attempts, progress, reviews, fn);
  }
  getAttempt(id: string) {
    return this.db.attempts.get(id);
  }
  async addAttempt(a: AttemptRecord) {
    await this.db.attempts.add(a);
  }
  listAttempts(limit: number) {
    return this.db.attempts.orderBy('at').reverse().limit(limit).toArray();
  }
  async countAttempts() {
    const [total, correct] = await Promise.all([
      this.db.attempts.count(),
      this.db.attempts.filter((a) => a.correct).count(),
    ]);
    return { total, correct };
  }
  async correctQuestionIds(lessonId: string, version: number) {
    const rows = await this.db.attempts.where({ lessonId, version }).toArray();
    return [...new Set(rows.filter((a) => a.correct && a.questionId).map((a) => a.questionId))];
  }
  getProgress(key: string) {
    return this.db.progress.get(key);
  }
  async putProgress(p: ProgressRecord) {
    await this.db.progress.put(p);
  }
  listProgress() {
    return this.db.progress.toArray();
  }
  getReview(key: string) {
    return this.db.reviews.get(key);
  }
  async putReview(r: ReviewRecord) {
    await this.db.reviews.put(r);
  }
  listReviews() {
    return this.db.reviews.toArray();
  }
  async clear() {
    await this.transaction(async () => {
      await Promise.all([
        this.db.attempts.clear(),
        this.db.progress.clear(),
        this.db.reviews.clear(),
      ]);
    });
  }
}
