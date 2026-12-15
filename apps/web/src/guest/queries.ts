import type { Lesson } from '@chordnori/content-schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DexieStore } from './dexie-store.js';
import { markStarted, submitAnswer, summary } from './model.js';

export const guestStore = new DexieStore();
const KEY = ['guest'] as const;

export const useSummary = () =>
  useQuery({ queryKey: [...KEY, 'summary'], queryFn: () => summary(guestStore, new Date()) });
export const useReviews = () =>
  useQuery({ queryKey: [...KEY, 'reviews'], queryFn: () => guestStore.listReviews() });
export const useAttempts = (limit = 10) =>
  useQuery({
    queryKey: [...KEY, 'attempts', limit],
    queryFn: () => guestStore.listAttempts(limit),
  });
export const useProgress = () =>
  useQuery({ queryKey: [...KEY, 'progress'], queryFn: () => guestStore.listProgress() });

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

export function useSubmitAnswer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { clientAttemptId: string; lesson: Lesson; choice: number }) =>
      submitAnswer(guestStore, { ...v, now: new Date() }),
    onSuccess: invalidate,
  });
}

export function useMarkStarted() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (lesson: Lesson) => markStarted(guestStore, lesson, new Date()),
    onSuccess: invalidate,
  });
}

export function useResetGuest() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: () => guestStore.clear(), onSuccess: invalidate });
}
