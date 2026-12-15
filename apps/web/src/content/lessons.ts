import { validate } from '@chordnori/content-engine';
import type { Lesson } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  FIFTH_NAMES,
  ROOT_NAMES,
  circleNext,
  pitchClassOf,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import inputs from '../../../../contents/fixtures/sample-inputs.json';

/** 6챕터와 주제 (프로토타입 Learn v0.4 커리큘럼). */
export const CHAPTERS: readonly { name: string; topics: readonly string[] }[] = [
  {
    name: '음악 기초',
    topics: ['음이름과 건반', '반음과 온음', '음정', '메이저 스케일', '마이너 스케일'],
  },
  { name: '기본 코드', topics: ['근음과 구성음', '메이저', '마이너', '디미니쉬', '어그먼트'] },
  {
    name: '5도권',
    topics: ['상행 5도권', '하행 5도권', '조성과 조표', '관계조', '다이어토닉 코드'],
  },
  { name: '코드 전위', topics: ['기본형', '1전위', '2전위', '탑루트', '보이스 리딩'] },
  { name: '7th 코드', topics: ['Maj7', 'm7', 'Dominant7', 'Half-diminished7', '3음과 7음'] },
  { name: '코드 진행', topics: ['토닉', '서브도미넌트', '도미넌트', 'ii–V–I', '하행 5도 진행'] },
];

export interface LessonView {
  lesson: Lesson;
  /** 썸네일 큰 글자 (예: C Major, C → G). */
  mark: string;
  desc: string;
  theme: '' | 'mint' | 'dark';
  chapterName: string;
  /** 선행 개념 안내 (앞 챕터). */
  prerequisite: string | null;
}

const fifthName = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

function toView(lesson: Lesson, index: number): LessonView {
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
    chapterName: CHAPTERS[lesson.chapter]!.name,
    prerequisite: lesson.chapter > 0 ? CHAPTERS[lesson.chapter - 1]!.name : null,
  };
}

/**
 * 샘플 강의를 불러와 계약·공식 검증을 통과한 배포본만 쓴다 (명세 L02 배포본만 표시).
 * 3단계는 저장소에 묶인 샘플을 쓰고, 4단계에서 API 조회로 바꾼다.
 */
function load(): LessonView[] {
  const files = import.meta.glob<unknown>('../../../../contents/fixtures/lessons/*.json', {
    eager: true,
    import: 'default',
  });
  const byId = new Map<string, Lesson>();
  for (const [path, raw] of Object.entries(files)) {
    const r = validate(raw);
    if (r.ok) byId.set(r.lesson.id, r.lesson);
    else console.error(`강의 검증 실패: ${path}`, r.errors);
  }
  const order = (inputs as { id: string }[]).map((i) => i.id);
  return [...byId.values()]
    .sort((a, b) => a.chapter - b.chapter || order.indexOf(a.id) - order.indexOf(b.id))
    .map(toView);
}

export const LESSONS: readonly LessonView[] = load();
export const findLesson = (id: string | null | undefined) =>
  LESSONS.find((l) => l.lesson.id === id);
