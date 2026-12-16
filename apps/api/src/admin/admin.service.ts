import { Inject, Injectable } from '@nestjs/common';
import { generate, validate } from '@chordnori/content-engine';
import { draftSchema, lessonSchema } from '@chordnori/content-schema';
import type { LessonDraft } from '@chordnori/content-schema';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { parseInput } from '../common/validation.js';
import { chapterSlug, ensureChapters, lockLesson, publishLocked } from '../content/publish.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';

const inputSchema = lessonSchema.pick({
  id: true,
  title: true,
  chapter: true,
  root: true,
  type: true,
  visual: true,
  dir: true,
});
const revision = z.number().int().min(1);
const draftBody = z.object({ expectedRevision: revision, draft: z.unknown() });
const generateBody = z.object({ expectedRevision: revision, input: inputSchema });
const reviewBody = z.object({
  revision,
  checks: z.object({
    theory: z.boolean(),
    captions: z.boolean(),
    answer: z.boolean(),
    copyright: z.boolean(),
  }),
});
const publishBody = z.object({ expectedRevision: revision });

export type Checks = z.infer<typeof reviewBody>['checks'];
export const allChecked = (c: Checks) => c.theory && c.captions && c.answer && c.copyright;

/** 초안을 배포 계약으로 미리 검사한 결과 (Studio 표시용). */
function preview(draft: LessonDraft) {
  const r = validate({ ...draft, version: 1, status: 'published' });
  return r.ok ? { ok: true as const, errors: [] } : { ok: false as const, errors: r.errors };
}

@Injectable()
export class AdminService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list() {
    const lessons = await this.prisma.lesson.findMany({
      include: { draft: true, reviews: true, concept: { include: { chapter: true } } },
      orderBy: [{ concept: { chapter: { sortOrder: 'asc' } } }, { concept: { sortOrder: 'asc' } }],
    });
    return lessons.map((l) => {
      const draft = l.draft?.bodyJson as unknown as LessonDraft | undefined;
      const review = l.reviews.find((r) => r.draftRevision === l.draft?.revision);
      return {
        id: l.slug,
        title: draft?.title ?? l.concept.title,
        chapter: l.concept.chapter.sortOrder,
        revision: l.draft?.revision ?? null,
        reviewed: review ? allChecked(review.checkJson as Checks) : false,
        latestVersion: l.latestPublishedVersion,
        updatedAt: l.draft?.updatedAt.toISOString() ?? l.createdAt.toISOString(),
      };
    });
  }

  async get(slug: string) {
    const l = await this.prisma.lesson.findUnique({
      where: { slug },
      include: { draft: true, reviews: true, versions: { orderBy: { version: 'desc' } } },
    });
    if (!l?.draft) throw notFound('강의를 찾을 수 없습니다');
    const draft = l.draft.bodyJson as unknown as LessonDraft;
    const review = l.reviews.find((r) => r.draftRevision === l.draft!.revision);
    return {
      id: l.slug,
      revision: l.draft.revision,
      draft,
      updatedAt: l.draft.updatedAt.toISOString(),
      review: review
        ? {
            revision: review.draftRevision,
            checks: review.checkJson as Checks,
            reviewedAt: review.reviewedAt.toISOString(),
          }
        : null,
      validation: preview(draft),
      latestVersion: l.latestPublishedVersion,
      versions: l.versions.map((v) => ({
        version: v.version,
        versionId: v.id,
        checksum: v.checksum,
        publishedAt: v.publishedAt.toISOString(),
      })),
    };
  }

  /** 개념·강의를 만들고 규칙 기반 초안을 1번째 리비전으로 넣는다. */
  async create(actorId: string, body: unknown) {
    const input = parseInput(inputSchema, body);
    const draft = generate(input);
    try {
      await this.prisma.$transaction(async (tx) => {
        await ensureChapters(tx);
        const chapter = await tx.chapter.findUniqueOrThrow({
          where: { slug: chapterSlug(input.chapter) },
        });
        const order = await tx.concept.count({ where: { chapterId: chapter.id } });
        const concept = await tx.concept.create({
          data: { chapterId: chapter.id, slug: input.id, title: input.title, sortOrder: order },
        });
        const lesson = await tx.lesson.create({ data: { conceptId: concept.id, slug: input.id } });
        await tx.lessonDraft.create({
          data: {
            lessonId: lesson.id,
            revision: 1,
            bodyJson: draft as unknown as Prisma.InputJsonValue,
            updatedBy: actorId,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId,
            action: 'lesson.create',
            targetId: lesson.id,
            metadata: { slug: input.id },
          },
        });
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw conflict('CONFLICT', '같은 ID의 강의가 있습니다');
      throw e;
    }
    return this.get(input.id);
  }

  /** 초안 저장. expectedRevision이 다르면 409. 리비전이 바뀌므로 이전 검수는 무효가 된다. */
  async saveDraft(actorId: string, slug: string, body: unknown) {
    const { expectedRevision, draft: raw } = parseInput(draftBody, body);
    const draft = parseInput(draftSchema, raw);
    if (draft.id !== slug) throw badRequest('초안 ID는 바꿀 수 없습니다');
    return this.writeDraft(actorId, slug, expectedRevision, draft, 'lesson.draft');
  }

  /** 입력으로 초안을 다시 생성한다 (S01). */
  async regenerate(actorId: string, slug: string, body: unknown) {
    const { expectedRevision, input } = parseInput(generateBody, body);
    if (input.id !== slug) throw badRequest('초안 ID는 바꿀 수 없습니다');
    return this.writeDraft(actorId, slug, expectedRevision, generate(input), 'lesson.generate');
  }

  private async writeDraft(
    actorId: string,
    slug: string,
    expected: number,
    draft: LessonDraft,
    action: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const locked = await lockLesson(tx, slug);
      if (!locked) throw notFound('강의를 찾을 수 없습니다');
      const updated = await tx.lessonDraft.updateMany({
        where: { lessonId: locked.id, revision: expected },
        data: {
          revision: expected + 1,
          bodyJson: draft as unknown as Prisma.InputJsonValue,
          updatedBy: actorId,
        },
      });
      if (updated.count !== 1)
        throw conflict('REVISION_CONFLICT', '다른 곳에서 먼저 고쳤습니다. 새로 불러오세요');
      await tx.auditEvent.create({
        data: { actorId, action, targetId: locked.id, metadata: { revision: expected + 1 } },
      });
    });
    return this.get(slug);
  }

  /** 현재 리비전의 4개 검수 (S02). 리비전이 다르면 409. */
  async review(actorId: string, slug: string, body: unknown) {
    const { revision: rev, checks } = parseInput(reviewBody, body);
    await this.prisma.$transaction(async (tx) => {
      const locked = await lockLesson(tx, slug);
      if (!locked) throw notFound('강의를 찾을 수 없습니다');
      const draft = await tx.lessonDraft.findUniqueOrThrow({ where: { lessonId: locked.id } });
      if (draft.revision !== rev)
        throw conflict('REVISION_CONFLICT', '검수한 초안이 최신이 아닙니다');
      await tx.contentReview.upsert({
        where: { lessonId_draftRevision: { lessonId: locked.id, draftRevision: rev } },
        update: { checkJson: checks, reviewerId: actorId, reviewedAt: new Date() },
        create: { lessonId: locked.id, draftRevision: rev, checkJson: checks, reviewerId: actorId },
      });
      await tx.auditEvent.create({
        data: {
          actorId,
          action: 'lesson.review',
          targetId: locked.id,
          metadata: { revision: rev, ...checks },
        },
      });
    });
    return this.get(slug);
  }

  /** 배포 (S03): 리비전·4개 검수 확인 → 불변 버전. */
  async publish(actorId: string, slug: string, body: unknown) {
    const { expectedRevision } = parseInput(publishBody, body);
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockLesson(tx, slug);
      if (!locked) throw notFound('강의를 찾을 수 없습니다');
      const draft = await tx.lessonDraft.findUniqueOrThrow({ where: { lessonId: locked.id } });
      if (draft.revision !== expectedRevision) {
        throw conflict('REVISION_CONFLICT', '배포하려는 초안이 최신이 아닙니다');
      }
      const review = await tx.contentReview.findUnique({
        where: { lessonId_draftRevision: { lessonId: locked.id, draftRevision: draft.revision } },
      });
      if (!review || !allChecked(review.checkJson as Checks)) {
        throw conflict('REVIEW_INCOMPLETE', '4개 검수를 모두 마쳐야 배포할 수 있습니다');
      }
      const body = parseInput(draftSchema, draft.bodyJson);
      return publishLocked(tx, locked.id, body, actorId, 'lesson.publish');
    });
  }

  async versions(slug: string) {
    const l = await this.prisma.lesson.findUnique({
      where: { slug },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          include: { publisher: { select: { email: true } } },
        },
      },
    });
    if (!l) throw notFound('강의를 찾을 수 없습니다');
    return l.versions.map((v) => ({
      version: v.version,
      versionId: v.id,
      schemaVersion: v.schemaVersion,
      checksum: v.checksum,
      publishedAt: v.publishedAt.toISOString(),
      publishedBy: v.publisher.email,
    }));
  }
}
