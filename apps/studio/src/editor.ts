import type { AdminLessonDetail, ReviewChecks } from '@chordnori/api-client';
import type { DraftV2, Topic, TopicKind } from '@chordnori/content-schema';
import { CHORD_FORMULAS } from '@chordnori/music-engine';

/** 4개 검수 항목 (명세 S02). */
export const CHECKS: readonly { key: keyof ReviewChecks; label: string; hint: string }[] = [
  { key: 'theory', label: '음악 이론', hint: '구성음·전위·5도 이동이 공식과 맞다' },
  { key: 'captions', label: '자막', hint: '5구간 문구가 정확하고 읽기 쉽다' },
  { key: 'answer', label: '정답', hint: '정답이 하나뿐이고 해설이 맞다' },
  { key: 'copyright', label: '저작권', hint: '외부 저작물을 쓰지 않았다' },
];

export const NO_CHECKS: ReviewChecks = {
  theory: false,
  captions: false,
  answer: false,
  copyright: false,
};

export const allChecked = (c: ReviewChecks) => CHECKS.every(({ key }) => c[key]);

/** 저장하지 않은 수정이 있는지 (키 순서와 관계없이 비교). */
export function isDirty(saved: DraftV2, edited: DraftV2): boolean {
  return JSON.stringify(sortKeys(saved)) !== JSON.stringify(sortKeys(edited));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

export type Step = 'edit' | 'review' | 'publish';

/** 지금 할 일과 배포 가능 여부. 서버가 최종 판단하고 화면은 안내만 한다. */
export function status(detail: AdminLessonDetail, dirty: boolean) {
  const reviewed = Boolean(detail.review && allChecked(detail.review.checks));
  const valid = detail.validation.ok;
  const canReview = !dirty && valid;
  const canPublish = !dirty && valid && reviewed;
  let next: Step = 'edit';
  if (!dirty && valid) next = reviewed ? 'publish' : 'review';
  return { reviewed, valid, canReview, canPublish, next };
}

/** 원문 보기에서 쓰는 짧은 checksum. */
export const shortSum = (sum: string) => `${sum.slice(0, 8)}…${sum.slice(-4)}`;

/** 주제 종류 (Studio 선택 목록 순서). */
export const TOPIC_KINDS: readonly { kind: TopicKind; label: string }[] = [
  { kind: 'naturals', label: '음이름 (흰건반)' },
  { kind: 'interval', label: '음정' },
  { kind: 'scale', label: '스케일' },
  { kind: 'chord', label: '코드 구성음' },
  { kind: 'inversion', label: '전위' },
  { kind: 'circle', label: '5도권 이동' },
  { kind: 'keysig', label: '조표' },
  { kind: 'relative', label: '관계조' },
  { kind: 'diatonic', label: '다이어토닉 코드' },
  { kind: 'voicelead', label: '보이스 리딩 (I → IV)' },
  { kind: 'guidetones', label: '가이드 톤 (3음·7음)' },
  { kind: 'function', label: '화음 기능' },
  { kind: 'progression', label: '코드 진행' },
];

export const SEVENTHS = ['Maj7', 'm7', '7', 'm7♭5'] as const;

/** 주제 종류를 바꿀 때 기본값. 이전 주제의 근음은 이어받는다. */
export function topicFor(kind: TopicKind, prev?: Topic): Topic {
  const root = prev && 'root' in prev ? prev.root : 0;
  switch (kind) {
    case 'naturals':
      return { kind };
    case 'interval':
      return { kind, root, semitones: 4 };
    case 'scale':
      return { kind, root, mode: 'major' };
    case 'chord':
      return { kind, root, quality: 'Major' };
    case 'inversion':
      return { kind, root, quality: 'Major', inversion: 1 };
    case 'circle':
      return { kind, root, dir: 1 };
    case 'guidetones':
      return { kind, root, quality: '7' };
    case 'function':
      return { kind, root, degree: 5 };
    case 'progression':
      return { kind, root, degrees: [2, 5, 1] };
    default:
      return { kind, root };
  }
}

/** 전위 선택지: 3화음은 0~2, 7th는 0~3. */
export const inversionsOf = (quality: keyof typeof CHORD_FORMULAS) =>
  CHORD_FORMULAS[quality].map((_, i) => i);

/** "2, 5, 1" → [2, 5, 1]. 1~7 정수 2~6개가 아니면 null. */
export function parseDegrees(text: string): number[] | null {
  const parts = text.split(/[\s,–-]+/u).filter(Boolean);
  if (parts.length < 2 || parts.length > 6) return null;
  const nums = parts.map(Number);
  return nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 7) ? nums : null;
}
