import type { ChordQuality } from '@chordnori/music-engine';
import { useEffect, useState } from 'react';
import { create } from 'zustand';

export type Page = 'home' | 'shorts' | 'practice' | 'review' | 'me';
export type PracticeMode = 'chord' | 'circle' | 'free';

interface UiState {
  toast: string | null;
  notify: (message: string) => void;
  practice: {
    mode: PracticeMode;
    root: number;
    type: ChordQuality;
    inv: number;
    circleKey: number;
    dir: 1 | -1;
  };
  setPractice: (p: Partial<UiState['practice']>) => void;
  free: number[];
  toggleFree: (midi: number) => void;
  clearFree: () => void;
  quiz: { lessonId: string; reviewing: boolean } | null;
  openQuiz: (lessonId: string, reviewing?: boolean) => void;
  closeQuiz: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiState>((set) => ({
  toast: null,
  notify: (message) => {
    clearTimeout(toastTimer);
    set({ toast: message });
    toastTimer = setTimeout(() => set({ toast: null }), 3200);
  },
  practice: { mode: 'chord', root: 0, type: 'Major', inv: 0, circleKey: 0, dir: -1 },
  setPractice: (p) => set((s) => ({ practice: { ...s.practice, ...p } })),
  free: [],
  toggleFree: (m) =>
    set((s) => ({
      free: s.free.includes(m)
        ? s.free.filter((x) => x !== m)
        : [...s.free, m].sort((a, b) => a - b),
    })),
  clearFree: () => set({ free: [] }),
  quiz: null,
  openQuiz: (lessonId, reviewing = false) => set({ quiz: { lessonId, reviewing } }),
  closeQuiz: () => set({ quiz: null }),
}));

/** 해시 라우팅: #/home, #/shorts/<id>, #/practice, #/review, #/me */
export function parseHash(hash: string): { page: Page; param: string | null } {
  const [, page = 'home', param = null] = hash.replace(/^#/, '').split('/');
  const pages: Page[] = ['home', 'shorts', 'practice', 'review', 'me'];
  return pages.includes(page as Page)
    ? { page: page as Page, param }
    : { page: 'home', param: null };
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (page: Page, param?: string) => {
  window.location.hash = `/${page}${param ? `/${param}` : ''}`;
};
