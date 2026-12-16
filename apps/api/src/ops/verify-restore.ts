import { canonicalJson, sha256 } from '../common/canonical-json.js';
import type { Prisma } from '../generated/prisma/client.js';

/** PrismaService 또는 트랜잭션. */
type Db = Prisma.TransactionClient;

/** 백업·복구 점검 대상 표 (명세 6장 13개). */
export const TABLES = [
  'users',
  'sessions',
  'chapters',
  'concepts',
  'lessons',
  'lesson_drafts',
  'content_reviews',
  'lesson_versions',
  'questions',
  'attempts',
  'lesson_progress',
  'review_items',
  'audit_events',
] as const;

const TRIGGERS = ['lesson_versions_immutable', 'questions_immutable'] as const;

export interface RestoreReport {
  counts: Record<(typeof TABLES)[number], number>;
  versions: number;
  problems: string[];
}

/**
 * 복구한 DB가 쓸 수 있는지 본다 (명세 6장 백업·복구 훈련):
 * 표 13개, 배포본 checksum 재계산, 최신 포인터, 버전마다 문제, 불변 트리거.
 * 개인 데이터 내용은 읽지 않고 개수만 센다.
 */
export async function verifyRestore(prisma: Db): Promise<RestoreReport> {
  const problems: string[] = [];
  const counts = {} as RestoreReport['counts'];
  for (const t of TABLES) {
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${t}"`);
    counts[t] = Number(rows[0]!.n);
  }

  const versions = await prisma.lessonVersion.findMany({
    select: { id: true, lessonId: true, version: true, bodyJson: true, checksum: true },
  });
  for (const v of versions) {
    if (sha256(canonicalJson(v.bodyJson)) !== v.checksum) {
      problems.push(`checksum 불일치: lesson_versions ${v.id}`);
    }
  }

  const lessons = await prisma.lesson.findMany({
    where: { latestPublishedVersion: { not: null } },
    select: { id: true, slug: true, latestPublishedVersion: true },
  });
  const have = new Set(versions.map((v) => `${v.lessonId}@${v.version}`));
  for (const l of lessons) {
    if (!have.has(`${l.id}@${l.latestPublishedVersion}`)) {
      problems.push(`최신 버전 없음: ${l.slug} v${l.latestPublishedVersion}`);
    }
  }

  const perVersion = await prisma.question.groupBy({ by: ['lessonVersionId'], _count: true });
  const withQuestions = new Set(perVersion.map((q) => q.lessonVersionId));
  for (const v of versions) {
    if (!withQuestions.has(v.id)) problems.push(`문제 없음: lesson_versions ${v.id}`);
  }

  const triggers = await prisma.$queryRaw<{ tgname: string }[]>`
    SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname = ANY(${[...TRIGGERS]})`;
  const found = new Set(triggers.map((t) => t.tgname));
  for (const t of TRIGGERS) if (!found.has(t)) problems.push(`불변 트리거 없음: ${t}`);

  return { counts, versions: versions.length, problems };
}
