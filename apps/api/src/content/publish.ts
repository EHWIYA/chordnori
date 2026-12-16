import { publish as publishDraft, questionsOf, validate } from '@chordnori/content-engine';
import { CHAPTER_TITLES, SCHEMA_VERSION } from '@chordnori/content-schema';
import type { Lesson, LessonDraft } from '@chordnori/content-schema';
import { canonicalJson, sha256 } from '../common/canonical-json.js';
import { badRequest, conflict } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/** 배포본 checksum: 서버 canonical JSON의 SHA-256 (명세 4장). */
export const lessonChecksum = (lesson: Lesson) => sha256(canonicalJson(lesson));

/** 버전 번호만 다른 같은 내용인지 비교할 때 쓰는 값. */
const contentKey = (body: Omit<Lesson, 'version'> | Lesson) => {
  const { version: _v, ...rest } = body as Lesson;
  return canonicalJson(rest);
};

export const chapterSlug = (chapter: number) => `ch-${chapter}`;

/** 6챕터 행이 없으면 만든다. */
export async function ensureChapters(tx: Tx) {
  for (const [i, title] of CHAPTER_TITLES.entries()) {
    await tx.chapter.upsert({
      where: { slug: chapterSlug(i) },
      update: { title, sortOrder: i },
      create: { slug: chapterSlug(i), title, sortOrder: i },
    });
  }
}

/** 강의 행을 잠근다 (배포 동시 실행 방지). 없으면 null. */
export async function lockLesson(tx: Tx, slug: string): Promise<{ id: string } | null> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM lessons WHERE slug = ${slug} FOR UPDATE`;
  return rows[0] ?? null;
}

export interface PublishOutcome {
  versionId: string;
  version: number;
  checksum: string;
}

/**
 * 배포 트랜잭션 본체 (명세 6장): 잠근 강의의 초안을 검증해 불변 버전과 문제를 만들고
 * 최신 포인터·개념 정보·감사 기록을 갱신한다. 호출하는 쪽이 잠금·검수 확인을 끝낸 뒤 부른다.
 */
export async function publishLocked(
  tx: Tx,
  lessonId: string,
  draft: LessonDraft,
  actorId: string,
  action: string,
): Promise<PublishOutcome> {
  const lesson = await tx.lesson.findUniqueOrThrow({
    where: { id: lessonId },
    include: { concept: true },
  });
  const latest = lesson.latestPublishedVersion
    ? await tx.lessonVersion.findUnique({
        where: { lessonId_version: { lessonId, version: lesson.latestPublishedVersion } },
      })
    : null;
  const version = (lesson.latestPublishedVersion ?? 0) + 1;

  const checked = validate({ ...draft, version, status: 'published' });
  if (!checked.ok) throw badRequest('초안이 배포 계약을 통과하지 못했습니다', checked.errors);
  const body = publishDraft(draft, version);
  if (body.id !== lesson.slug) throw badRequest('초안 ID가 강의 ID와 다릅니다');
  if (latest && contentKey(latest.bodyJson as unknown as Lesson) === contentKey(body)) {
    throw conflict('NO_CHANGES', '최신 배포본과 내용이 같습니다');
  }

  const checksum = lessonChecksum(body);
  const created = await tx.lessonVersion.create({
    data: {
      lessonId,
      version,
      schemaVersion: SCHEMA_VERSION,
      bodyJson: body as unknown as Prisma.InputJsonValue,
      checksum,
      publishedBy: actorId,
    },
  });
  for (const q of questionsOf(body)) {
    await tx.question.create({
      data: {
        lessonVersionId: created.id,
        conceptId: lesson.conceptId,
        sortOrder: q.sortOrder,
        type: q.type,
        prompt: q.prompt,
        optionsJson: q.options,
        answerSpec: q.answerSpec as unknown as Prisma.InputJsonValue,
        explanation: q.explanation,
        ruleVersion: q.ruleVersion,
      },
    });
  }
  const chapter = await tx.chapter.findUniqueOrThrow({
    where: { slug: chapterSlug(body.chapter) },
  });
  await tx.concept.update({
    where: { id: lesson.conceptId },
    data: { title: body.title, chapterId: chapter.id },
  });
  await tx.lesson.update({ where: { id: lessonId }, data: { latestPublishedVersion: version } });
  await tx.auditEvent.create({
    data: {
      actorId,
      action,
      targetId: lessonId,
      metadata: { slug: lesson.slug, version, checksum },
    },
  });
  return { versionId: created.id, version, checksum };
}
