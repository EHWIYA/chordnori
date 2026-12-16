import type { AdminLessonDetail } from '@chordnori/api-client';
import type { LessonDraft } from '@chordnori/content-schema';
import { describe, expect, it } from 'vitest';
import { NO_CHECKS, isDirty, shortSum, status } from './editor.js';

const draft = {
  schemaVersion: 1,
  id: 'c-major',
  title: 'C 메이저',
  chapter: 1,
  root: 0,
  type: 'Major',
  visual: 'piano',
  dir: 1,
  duration: 45,
  steps: [],
  quiz: { prompt: 'p', options: ['a', 'b', 'c', 'd'], answer: 0, explanation: 'e' },
  status: 'draft',
} as unknown as LessonDraft;

const detail = (over: Partial<AdminLessonDetail> = {}): AdminLessonDetail => ({
  id: 'c-major',
  revision: 1,
  draft,
  updatedAt: '2026-12-16T00:00:00.000Z',
  review: null,
  validation: { ok: true, errors: [] },
  latestVersion: null,
  versions: [],
  ...over,
});
const all = { theory: true, captions: true, answer: true, copyright: true };

describe('isDirty', () => {
  it('키 순서가 달라도 같은 내용이면 수정 없음', () => {
    const { title, ...rest } = draft;
    expect(isDirty(draft, { title, ...rest } as LessonDraft)).toBe(false);
  });
  it('문구가 바뀌면 수정 있음', () => {
    expect(isDirty(draft, { ...draft, title: '바뀜' })).toBe(true);
  });
});

describe('status', () => {
  it('검수 전: 검수할 차례, 배포 불가', () => {
    expect(status(detail(), false)).toMatchObject({
      next: 'review',
      canReview: true,
      canPublish: false,
    });
  });
  it('4개 모두 검수: 배포 가능', () => {
    expect(
      status(detail({ review: { revision: 1, checks: all, reviewedAt: '' } }), false),
    ).toMatchObject({
      next: 'publish',
      canPublish: true,
    });
  });
  it('하나라도 빠지면 배포 불가', () => {
    const checks = { ...all, copyright: false };
    expect(
      status(detail({ review: { revision: 1, checks, reviewedAt: '' } }), false).canPublish,
    ).toBe(false);
  });
  it('저장하지 않은 수정이 있으면 검수·배포 모두 막는다', () => {
    const s = status(detail({ review: { revision: 1, checks: all, reviewedAt: '' } }), true);
    expect(s).toMatchObject({ next: 'edit', canReview: false, canPublish: false });
  });
  it('계약 검증 실패면 수정할 차례', () => {
    const s = status(
      detail({ validation: { ok: false, errors: [{ path: 'steps.2.notes', message: 'x' }] } }),
      false,
    );
    expect(s).toMatchObject({ next: 'edit', canReview: false });
  });
});

it('shortSum', () => {
  expect(shortSum('0123456789abcdef'.repeat(4))).toBe('01234567…cdef');
  expect(NO_CHECKS).toEqual({ theory: false, captions: false, answer: false, copyright: false });
});
