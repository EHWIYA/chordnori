import type { AttemptRecord, GuestStore, ProgressRecord, ReviewRecord } from './store.js';

/** 테스트용 메모리 저장소 (GuestStore와 같은 동작). */
export class MemoryStore implements GuestStore {
  private attempts = new Map<string, AttemptRecord>();
  private progress = new Map<string, ProgressRecord>();
  private reviews = new Map<string, ReviewRecord>();

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const snapshot = [
      new Map(this.attempts),
      new Map(this.progress),
      new Map(this.reviews),
    ] as const;
    try {
      return await fn();
    } catch (e) {
      [this.attempts, this.progress, this.reviews] = snapshot;
      throw e;
    }
  }
  async getAttempt(id: string) {
    return this.attempts.get(id);
  }
  async addAttempt(a: AttemptRecord) {
    if (this.attempts.has(a.clientAttemptId)) throw new Error('duplicate clientAttemptId');
    this.attempts.set(a.clientAttemptId, { ...a });
  }
  async listAttempts(limit: number) {
    return [...this.attempts.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }
  async countAttempts() {
    const all = [...this.attempts.values()];
    return { total: all.length, correct: all.filter((a) => a.correct).length };
  }
  async correctQuestionIds(lessonId: string, version: number) {
    const ids = [...this.attempts.values()]
      .filter((a) => a.correct && a.lessonId === lessonId && a.version === version)
      .map((a) => a.questionId);
    return [...new Set(ids)];
  }
  async getProgress(key: string) {
    return this.progress.get(key);
  }
  async putProgress(p: ProgressRecord) {
    this.progress.set(p.lessonKey, { ...p });
  }
  async listProgress() {
    return [...this.progress.values()];
  }
  async getReview(key: string) {
    return this.reviews.get(key);
  }
  async putReview(r: ReviewRecord) {
    this.reviews.set(r.conceptKey, { ...r });
  }
  async listReviews() {
    return [...this.reviews.values()];
  }
  async clear() {
    this.attempts.clear();
    this.progress.clear();
    this.reviews.clear();
  }
}
