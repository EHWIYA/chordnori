import type { LessonSummary } from '@chordnori/api-client';
import { markStarted, submitAnswer, summary } from '@chordnori/guest-model';
import type { Summary } from '@chordnori/guest-model';
import { CHAPTER_TITLES } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  FIFTH_NAMES,
  ROOT_NAMES,
  circleNext,
  pitchClassOf,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { isDue } from '@chordnori/review-engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, useLearner } from './api';
import { SqliteStore } from './guest/sqlite-store';

/**
 * 모바일 학습 데이터. 웹과 같은 규칙: 콘텐츠·채점은 서버, 게스트 기록은 기기(SQLite),
 * 회원 기록은 서버 (명세 8장). 게스트 → 계정 이관은 후속.
 */
export const guestStore = new SqliteStore();

const fifthName = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

export interface LessonView {
  lesson: LessonSummary;
  mark: string;
  desc: string;
  chapterName: string;
}

export function toView(lesson: LessonSummary): LessonView {
  const circle = lesson.visual === 'circle';
  return {
    lesson,
    mark: circle
      ? `${fifthName(lesson.root)} → ${fifthName(circleNext(lesson.root, lesson.dir))}`
      : `${ROOT_NAMES[lesson.root]} ${lesson.type}`,
    desc: circle
      ? `완전5도 ${lesson.dir === 1 ? '위' : '아래'}로 이동하는 조성의 지도`
      : `반음 공식 ${CHORD_FORMULAS[lesson.type as ChordQuality].join(' · ')}`,
    chapterName: CHAPTER_TITLES[lesson.chapter] ?? '',
  };
}

export const useCatalog = () =>
  useQuery({
    queryKey: ['catalog'],
    queryFn: async () =>
      (await api.chapters()).flatMap((c) => c.concepts.flatMap((k) => k.lessons)).map(toView),
    staleTime: 60_000,
    retry: 1,
  });

export const useLessonPayload = (id?: string, version?: number) =>
  useQuery({
    queryKey: ['lesson', id, version],
    queryFn: () => api.version(id!, version!),
    enabled: Boolean(id && version),
    staleTime: Infinity,
  });

export const useQuestions = (id?: string, version?: number) =>
  useQuery({
    queryKey: ['questions', id, version],
    queryFn: () => api.questions(id!, version!),
    enabled: Boolean(id && version),
    staleTime: Infinity,
  });

export interface ReviewView {
  key: string;
  lessonId: string;
  title: string | null;
  stage: number;
  wrongCount: number;
  dueAt: string | null;
  completed: boolean;
}

export const reviewIsDue = (r: ReviewView, now: Date) =>
  isDue({ ...r, lastAttemptId: '', updatedAt: '' }, now);

const KEY = 'learn';

export function useSummary() {
  const who = useLearner();
  return useQuery({
    queryKey: [KEY, who, 'summary'],
    queryFn: async (): Promise<Summary> => {
      if (who === 'guest') return summary(guestStore, new Date());
      const [me, reviews, progress] = await Promise.all([api.me(), api.reviews(), api.progress()]);
      const now = Date.now();
      const active = reviews.filter((r) => !r.completed);
      const { attempts, correct, completedLessons } = me.stats;
      return {
        completed: completedLessons,
        attempts,
        accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
        activeReviews: active.length,
        dueReviews: active.filter((r) => r.dueAt && Date.parse(r.dueAt) <= now).length,
        lastLessonId: progress[0]?.lessonId ?? null,
      };
    },
  });
}

export function useCompleted(): Set<string> {
  const who = useLearner();
  const { data } = useQuery({
    queryKey: [KEY, who, 'progress'],
    queryFn: async () =>
      who === 'guest'
        ? (await guestStore.listProgress()).map((p) => ({
            id: p.lessonId,
            done: p.status === 'completed',
          }))
        : (await api.progress()).map((p) => ({ id: p.lessonId, done: p.status === 'completed' })),
  });
  return new Set((data ?? []).filter((p) => p.done).map((p) => p.id));
}

export function useReviews() {
  const who = useLearner();
  return useQuery({
    queryKey: [KEY, who, 'reviews'],
    queryFn: async (): Promise<ReviewView[]> =>
      who === 'guest'
        ? (await guestStore.listReviews()).map((r) => ({ ...r, key: r.conceptKey, title: null }))
        : (await api.reviews()).map((r) => ({ ...r, key: r.conceptId })),
  });
}

export interface QuizSubmit {
  clientAttemptId: string;
  lesson: { id: string; version: number; versionId: string };
  conceptId: string;
  questionId: string;
  choice: number;
  reviewing: boolean;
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
      const answer = { type: 'choice' as const, index: v.choice };
      if (who === 'guest') {
        return submitAnswer(guestStore, {
          clientAttemptId: v.clientAttemptId,
          lesson: v.lesson,
          choice: v.choice,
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
    mutationFn: async (l: { id: string; version: number; versionId: string }) => {
      if (who === 'guest') await markStarted(guestStore, l, new Date());
      else await api.markStarted(l.versionId);
    },
    onSuccess: invalidate,
  });
}

export function useResetGuest() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: () => guestStore.clear(), onSuccess: invalidate });
}
