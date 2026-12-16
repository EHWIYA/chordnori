import type { ChordQuality } from '@chordnori/music-engine';
import { create } from 'zustand';

export type Tab = 'home' | 'shorts' | 'practice' | 'review' | 'me';

interface Nav {
  tab: Tab;
  lessonId: string | null;
  quiz: { lessonId: string; reviewing: boolean } | null;
  practice: {
    mode: 'chord' | 'circle';
    root: number;
    type: ChordQuality;
    inv: number;
    key: number;
    dir: 1 | -1;
  };
  toast: string | null;
  go: (tab: Tab, lessonId?: string) => void;
  openQuiz: (lessonId: string, reviewing?: boolean) => void;
  closeQuiz: () => void;
  setPractice: (p: Partial<Nav['practice']>) => void;
  notify: (m: string) => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useNav = create<Nav>((set) => ({
  tab: 'home',
  lessonId: null,
  quiz: null,
  practice: { mode: 'chord', root: 0, type: 'Major', inv: 0, key: 0, dir: -1 },
  toast: null,
  go: (tab, lessonId) => set((s) => ({ tab, lessonId: lessonId ?? s.lessonId })),
  openQuiz: (lessonId, reviewing = false) => set({ quiz: { lessonId, reviewing } }),
  closeQuiz: () => set({ quiz: null }),
  setPractice: (p) => set((s) => ({ practice: { ...s.practice, ...p } })),
  notify: (m) => {
    clearTimeout(timer);
    set({ toast: m });
    timer = setTimeout(() => set({ toast: null }), 3000);
  },
}));
