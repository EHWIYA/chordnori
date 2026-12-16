import { isDue } from '@chordnori/review-engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, useLearner } from '../api.js';
import { DexieStore } from '../guest/dexie-store.js';
import { markStarted, submitAnswer, summary } from '@chordnori/guest-model';
import type { Answer } from '@chordnori/api-client';
import type { Summary } from '@chordnori/guest-model';

/**
 * 학습 기록 조회·저장. 게스트는 이 브라우저(IndexedDB)에 쓰고 채점만 서버에 묻는다.
 * 회원은 서버가 기준이다 (명세 8장). 게스트 기록을 계정으로 옮기는 일은 후속.
 */
export const guestStore = new DexieStore();

export interface ReviewView {
  key: string;
  lessonId: string;
  title: string | null;
  stage: number;
  wrongCount: number;
  dueAt: string | null;
  completed: boolean;
}

export interface AttemptView {
  id: string;
  lessonId: string;
  title: string | null;
  version: number;
  correct: boolean;
  at: string;
}

export interface LessonTarget {
  id: string;
  version: number;
  versionId: string;
}

export interface QuizSubmit {
  clientAttemptId: string;
  lesson: LessonTarget;
  conceptId: string;
  questionId: string;
  answer: Answer;
  /** 그 강의 버전의 문제 수 (게스트 완료 판정). */
  totalQuestions: number;
  reviewing: boolean;
}

const KEY = 'learn';

export function useSummary() {
  const who = useLearner();
  return useQuery({
    queryKey: [KEY, who, 'summary'],
    queryFn: async (): Promise<Summary> => {
      if (who === 'guest') return summary(guestStore, new Date());
      const [me, reviews, progress] = await Promise.all([api.me(), api.reviews(), api.progress()]);
      const now = new Date();
      const active = reviews.filter((r) => !r.completed);
      const { attempts, correct, completedLessons } = me.stats;
      return {
        completed: completedLessons,
        attempts,
        accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
        activeReviews: active.length,
        dueReviews: active.filter((r) => r.dueAt && Date.parse(r.dueAt) <= now.getTime()).length,
        lastLessonId: progress[0]?.lessonId ?? null,
      };
    },
  });
}

/** 완료한 강의 ID (어느 버전이든). */
export function useCompleted(): Set<string> {
  const who = useLearner();
  const { data } = useQuery({
    queryKey: [KEY, who, 'progress'],
    queryFn: async () =>
      who === 'guest'
        ? (await guestStore.listProgress()).map((p) => ({ lessonId: p.lessonId, status: p.status }))
        : (await api.progress()).map((p) => ({ lessonId: p.lessonId, status: p.status })),
  });
  return new Set((data ?? []).filter((p) => p.status === 'completed').map((p) => p.lessonId));
}

export function useReviews() {
  const who = useLearner();
  return useQuery({
    queryKey: [KEY, who, 'reviews'],
    queryFn: async (): Promise<ReviewView[]> =>
      who === 'guest'
        ? (await guestStore.listReviews()).map((r) => ({
            key: r.conceptKey,
            lessonId: r.lessonId,
            title: null,
            stage: r.stage,
            wrongCount: r.wrongCount,
            dueAt: r.dueAt,
            completed: r.completed,
          }))
        : (await api.reviews()).map((r) => ({
            key: r.conceptId,
            lessonId: r.lessonId,
            title: r.title,
            stage: r.stage,
            wrongCount: r.wrongCount,
            dueAt: r.dueAt,
            completed: r.completed,
          })),
  });
}

export const reviewIsDue = (r: ReviewView, now: Date) =>
  isDue({ ...r, lastAttemptId: '', updatedAt: '' }, now);

export function useAttempts(limit = 10) {
  const who = useLearner();
  return useQuery({
    queryKey: [KEY, who, 'attempts', limit],
    queryFn: async (): Promise<AttemptView[]> =>
      who === 'guest'
        ? (await guestStore.listAttempts(limit)).map((a) => ({
            id: a.clientAttemptId,
            lessonId: a.lessonId,
            title: null,
            version: a.version,
            correct: a.correct,
            at: a.at,
          }))
        : (await api.attempts(limit)).map((a) => ({
            id: a.attemptId,
            lessonId: a.lessonId,
            title: a.title,
            version: a.version,
            correct: a.correct,
            at: a.submittedAt,
          })),
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [KEY] });
}

export function useSubmitAnswer() {
  const who = useLearner();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: QuizSubmit): Promise<{ correct: boolean; explanation: string }> => {
      const { answer } = v;
      if (who === 'guest') {
        return submitAnswer(guestStore, {
          clientAttemptId: v.clientAttemptId,
          lesson: v.lesson,
          questionId: v.questionId,
          answer,
          totalQuestions: v.totalQuestions,
          now: new Date(),
          grade: () => api.gradeGuest(v.questionId, answer),
        });
      }
      return v.reviewing
        ? api.submitReview(v.conceptId, v.clientAttemptId, v.questionId, answer)
        : api.submitAttempt(v.clientAttemptId, v.questionId, answer);
    },
    onSuccess: invalidate,
  });
}

export function useMarkStarted() {
  const who = useLearner();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (lesson: LessonTarget) => {
      if (who === 'guest') await markStarted(guestStore, lesson, new Date());
      else await api.markStarted(lesson.versionId);
    },
    onSuccess: invalidate,
  });
}

export function useResetGuest() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: () => guestStore.clear(), onSuccess: invalidate });
}
