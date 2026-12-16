import { Inject, Injectable } from '@nestjs/common';
import { describeTopic, visualOf } from '@chordnori/content-engine';
import { readLesson, toPublicLessonV2 } from '@chordnori/content-schema';
import { grade } from '@chordnori/quiz-engine';
import type { AnswerSpec } from '@chordnori/quiz-engine';
import { z } from 'zod';
import { notFound } from '../common/errors.js';
import { parseInput } from '../common/validation.js';
import { PrismaService } from '../prisma.service.js';

export const answerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('choice'), index: z.number().int().min(0).max(3) }),
  z.object({ type: z.literal('ox'), value: z.boolean() }),
  z.object({
    type: z.literal('pitch-set'),
    notes: z.array(z.number().int().min(0).max(127)).min(1).max(12),
  }),
  z.object({ type: z.literal('bass'), note: z.number().int().min(0).max(127) }),
]);

const guestGradeSchema = z.object({ questionId: z.uuid(), answer: answerSchema });

/** 강의 요약 (배포본 메타데이터). v1 배포본도 v2로 읽어 같은 모양으로 준다. */
function summary(
  slug: string,
  v: { id: string; version: number; bodyJson: unknown; publishedAt: Date },
) {
  const b = readLesson(v.bodyJson);
  const { mark, desc } = describeTopic(b.topic);
  return {
    id: slug,
    title: b.title,
    chapter: b.chapter,
    topic: b.topic,
    visual: visualOf(b.topic),
    mark,
    desc,
    questionCount: b.questions.length,
    version: v.version,
    versionId: v.id,
    publishedAt: v.publishedAt.toISOString(),
  };
}

@Injectable()
export class ContentService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** 챕터 → 개념 → 최신 배포 강의. 배포본이 없는 강의는 보이지 않는다 (L02). */
  async chapters() {
    const chapters = await this.prisma.chapter.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        concepts: {
          orderBy: { sortOrder: 'asc' },
          include: { lessons: { where: { latestPublishedVersion: { not: null } } } },
        },
      },
    });
    const lessonIds = chapters.flatMap((c) => c.concepts.flatMap((k) => k.lessons));
    const versions = await this.prisma.lessonVersion.findMany({
      where: {
        OR: lessonIds.map((l) => ({ lessonId: l.id, version: l.latestPublishedVersion! })),
      },
    });
    const byLesson = new Map(versions.map((v) => [v.lessonId, v]));
    return chapters.map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      sortOrder: c.sortOrder,
      concepts: c.concepts
        .filter((k) => k.lessons.length > 0)
        .map((k) => ({
          id: k.id,
          slug: k.slug,
          title: k.title,
          sortOrder: k.sortOrder,
          lessons: k.lessons
            .filter((l) => byLesson.has(l.id))
            .map((l) => summary(l.slug, byLesson.get(l.id)!)),
        })),
    }));
  }

  async lesson(slug: string) {
    const lesson = await this.prisma.lesson.findUnique({ where: { slug } });
    if (!lesson?.latestPublishedVersion) throw notFound('강의를 찾을 수 없습니다');
    const v = await this.prisma.lessonVersion.findUniqueOrThrow({
      where: { lessonId_version: { lessonId: lesson.id, version: lesson.latestPublishedVersion } },
    });
    return { ...summary(slug, v), conceptId: lesson.conceptId, latestVersion: v.version };
  }

  private async version(slug: string, version: number) {
    if (!Number.isInteger(version) || version < 1) throw notFound('강의 버전을 찾을 수 없습니다');
    const v = await this.prisma.lessonVersion.findFirst({
      where: { version, lesson: { slug } },
      include: { lesson: true, questions: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!v) throw notFound('강의 버전을 찾을 수 없습니다');
    return v;
  }

  /** 공개 장면 payload: 정답·해설은 뺀다. 이전 버전도 조회할 수 있다 (S04). */
  async versionPayload(slug: string, version: number) {
    const v = await this.version(slug, version);
    return {
      versionId: v.id,
      conceptId: v.lesson.conceptId,
      latestVersion: v.lesson.latestPublishedVersion,
      checksum: v.checksum,
      lesson: toPublicLessonV2(readLesson(v.bodyJson)),
    };
  }

  async questions(slug: string, version: number) {
    const v = await this.version(slug, version);
    return v.questions.map((q) => ({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: q.optionsJson as string[],
    }));
  }

  /** 게스트 채점: 저장하지 않고 정답 여부와 해설만 준다 (정답은 서버에만 있다). */
  async gradeGuest(body: unknown) {
    const { questionId, answer } = parseInput(guestGradeSchema, body);
    const q = await this.prisma.question.findUnique({
      where: { id: questionId },
      include: { lessonVersion: true },
    });
    if (!q) throw notFound('문제를 찾을 수 없습니다');
    const r = grade(
      {
        questionId: q.id,
        version: q.lessonVersion.version,
        ruleVersion: q.ruleVersion,
        answerSpec: q.answerSpec as unknown as AnswerSpec,
        explanation: q.explanation,
      },
      answer,
    );
    return {
      questionId: q.id,
      correct: r.correct,
      explanation: r.explanation,
      ruleVersion: r.ruleVersion,
    };
  }
}
