import type { LessonSummary } from '@chordnori/api-client';
import { CHAPTER_TITLES } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  FIFTH_NAMES,
  ROOT_NAMES,
  circleNext,
  pitchClassOf,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.js';

/** 6챕터 주제 (프로토타입 Learn v0.4 커리큘럼 안내 문구). 챕터 이름은 content-schema가 기준이다. */
const TOPICS: readonly (readonly string[])[] = [
  ['음이름과 건반', '반음과 온음', '음정', '메이저 스케일', '마이너 스케일'],
  ['근음과 구성음', '메이저', '마이너', '디미니쉬', '어그먼트'],
  ['상행 5도권', '하행 5도권', '조성과 조표', '관계조', '다이어토닉 코드'],
  ['기본형', '1전위', '2전위', '탑루트', '보이스 리딩'],
  ['Maj7', 'm7', 'Dominant7', 'Half-diminished7', '3음과 7음'],
  ['토닉', '서브도미넌트', '도미넌트', 'ii–V–I', '하행 5도 진행'],
];

export const CHAPTERS = CHAPTER_TITLES.map((name, i) => ({ name, topics: TOPICS[i]! }));

export interface LessonView {
  /** 서버가 준 최신 배포본 요약 (정답 없음). */
  lesson: LessonSummary;
  /** 썸네일 큰 글자 (예: C Major, C → G). */
  mark: string;
  desc: string;
  theme: '' | 'mint' | 'dark';
  chapterName: string;
  /** 선행 개념 안내 (앞 챕터). */
  prerequisite: string | null;
}

const fifthName = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

export function toView(lesson: LessonSummary, index: number): LessonView {
  const circle = lesson.visual === 'circle';
  const formula = CHORD_FORMULAS[lesson.type as ChordQuality];
  return {
    lesson,
    mark: circle
      ? `${fifthName(lesson.root)} → ${fifthName(circleNext(lesson.root, lesson.dir))}`
      : `${ROOT_NAMES[lesson.root]} ${lesson.type}`,
    desc: circle
      ? `완전5도 ${lesson.dir === 1 ? '위' : '아래'}로 이동하는 조성의 지도`
      : `반음 공식 ${formula.join(' · ')}`,
    theme: circle ? 'dark' : index % 2 ? 'mint' : '',
    chapterName: CHAPTERS[lesson.chapter]?.name ?? '',
    prerequisite: lesson.chapter > 0 ? CHAPTERS[lesson.chapter - 1]!.name : null,
  };
}

/** 배포된 강의 목록 (명세 L02: 배포본만, 챕터·개념 순서). */
export const useCatalog = () =>
  useQuery({
    queryKey: ['catalog'],
    queryFn: async () => {
      const chapters = await api.chapters();
      return chapters
        .flatMap((c) => c.concepts.flatMap((k) => k.lessons))
        .map((l, i) => toView(l, i));
    },
    staleTime: 60_000,
    retry: 1,
  });

/** App이 목록을 받은 뒤에만 페이지를 그리므로 빈 배열은 로딩 중에만 보인다. */
export function useLessons(): readonly LessonView[] {
  return useCatalog().data ?? [];
}

export function useFindLesson() {
  const lessons = useLessons();
  return (id: string | null | undefined) => lessons.find((v) => v.lesson.id === id);
}

/** 강의 장면 payload (정답·해설 없음). 버전별로 캐시한다. */
export const useLessonPayload = (id: string, version: number) =>
  useQuery({
    queryKey: ['lesson', id, version],
    queryFn: () => api.version(id, version),
    enabled: Boolean(id && version),
    staleTime: Infinity,
  });

export const useQuestions = (id: string | undefined, version: number | undefined) =>
  useQuery({
    queryKey: ['questions', id, version],
    queryFn: () => api.questions(id!, version!),
    enabled: Boolean(id && version),
    staleTime: Infinity,
  });
