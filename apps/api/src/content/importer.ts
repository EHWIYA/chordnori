import { validateV2 } from '@chordnori/content-engine';
import { readLesson } from '@chordnori/content-schema';
import type { DraftV2, LessonV2 } from '@chordnori/content-schema';
import { canonicalJson } from '../common/canonical-json.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma.service.js';
import { chapterSlug, ensureChapters, lockLesson, publishLocked } from './publish.js';

export const SEED_USER_EMAIL = 'content-seed@chordnori.invalid';

export interface ImportResult {
  id: string;
  action: 'published' | 'unchanged';
  version: number;
}

const toDraft = (l: LessonV2): DraftV2 => {
  const { version: _v, status: _s, ...rest } = l;
  return { ...rest, status: 'draft' };
};

/**
 * 저장소의 검수된 강의 JSON을 DB에 넣는다 (시드·콘텐츠 반영용).
 * 최신 배포본과 내용이 같으면 건너뛰고, 다르면 초안 리비전을 올리고 검수 기록과 함께 새 버전으로 배포한다.
 * 저장소 JSON의 사람 검수 여부는 docs/qa 문서가 기준이다.
 */
export async function importLessons(
  prisma: PrismaService,
  lessons: unknown[],
): Promise<ImportResult[]> {
  const checked = lessons.map((raw, i) => {
    let lesson: LessonV2;
    try {
      lesson = readLesson(raw); // v1 배포본은 v2로 바꿔 읽는다
    } catch (e) {
      throw new Error(`${i}번째 강의 계약 오류: ${(e as Error).message}`);
    }
    const r = validateV2(lesson);
    if (!r.ok) {
      throw new Error(
        `${i}번째 강의 검증 실패: ${r.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`,
      );
    }
    return r.lesson;
  });
  const seedUser = await prisma.user.upsert({
    where: { email: SEED_USER_EMAIL },
    update: {},
    // 로그인할 수 없는 계정: 해시 형식이 아니라 검증이 항상 실패한다
    create: { email: SEED_USER_EMAIL, passwordHash: '!', role: 'learner' },
  });
  await prisma.$transaction((tx) => ensureChapters(tx));

  const results: ImportResult[] = [];
  for (const [order, lesson] of checked.entries()) {
    results.push(await prisma.$transaction((tx) => importOne(tx, lesson, order, seedUser.id)));
  }
  return results;
}

async function importOne(
  tx: Prisma.TransactionClient,
  lesson: LessonV2,
  order: number,
  actorId: string,
): Promise<ImportResult> {
  const draft = toDraft(lesson);
  const chapter = await tx.chapter.findUniqueOrThrow({
    where: { slug: chapterSlug(lesson.chapter) },
  });
  let locked = await lockLesson(tx, lesson.id);
  if (!locked) {
    const concept = await tx.concept.create({
      data: { chapterId: chapter.id, slug: lesson.id, title: lesson.title, sortOrder: order },
    });
    const created = await tx.lesson.create({ data: { conceptId: concept.id, slug: lesson.id } });
    await tx.lessonDraft.create({
      data: {
        lessonId: created.id,
        revision: 1,
        bodyJson: draft as unknown as Prisma.InputJsonValue,
        updatedBy: actorId,
      },
    });
    locked = { id: created.id };
  }
  const row = await tx.lesson.findUniqueOrThrow({
    where: { id: locked.id },
    include: { draft: true },
  });
  await tx.concept.update({ where: { id: row.conceptId }, data: { sortOrder: order } });

  if (row.latestPublishedVersion) {
    const latest = await tx.lessonVersion.findUniqueOrThrow({
      where: { lessonId_version: { lessonId: row.id, version: row.latestPublishedVersion } },
    });
    if (canonicalJson(toDraft(readLesson(latest.bodyJson))) === canonicalJson(draft)) {
      return { id: lesson.id, action: 'unchanged', version: latest.version };
    }
  }
  let revision = row.draft!.revision;
  if (canonicalJson(row.draft!.bodyJson) !== canonicalJson(draft)) {
    revision += 1;
    await tx.lessonDraft.update({
      where: { lessonId: row.id },
      data: { revision, bodyJson: draft as unknown as Prisma.InputJsonValue, updatedBy: actorId },
    });
  }
  const checks = { theory: true, captions: true, answer: true, copyright: true };
  await tx.contentReview.upsert({
    where: { lessonId_draftRevision: { lessonId: row.id, draftRevision: revision } },
    update: { checkJson: checks, reviewerId: actorId },
    create: { lessonId: row.id, draftRevision: revision, checkJson: checks, reviewerId: actorId },
  });
  const out = await publishLocked(tx, row.id, draft, actorId, 'content.import');
  return { id: lesson.id, action: 'published', version: out.version };
}
