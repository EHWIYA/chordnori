import type { AdminLessonDetail, ReviewChecks } from '@chordnori/api-client';
import type { LessonDraft } from '@chordnori/content-schema';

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
export function isDirty(saved: LessonDraft, edited: LessonDraft): boolean {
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
