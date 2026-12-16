import { Inject, Injectable } from '@nestjs/common';
import { readLesson } from '@chordnori/content-schema';
import { grade } from '@chordnori/quiz-engine';
import type { AnswerSpec } from '@chordnori/quiz-engine';
import { transition } from '@chordnori/review-engine';
import type { ReviewState } from '@chordnori/review-engine';
import { z } from 'zod';
import { canonicalJson } from '../common/canonical-json.js';
import { Clock } from '../common/clock.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { withRetry } from '../common/tx.js';
import { parseInput } from '../common/validation.js';
import { answerSchema } from '../content/content.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';

type Tx = Prisma.TransactionClient;

const attemptSchema = z.object({
  clientAttemptId: z.uuid(),
  questionId: z.uuid(),
  answer: answerSchema,
});
const progressSchema = z.object({ status: z.literal('started') });
const dueSchema = z.object({ dueBefore: z.iso.datetime({ offset: true }).optional() });
const limitSchema = z.coerce.number().int().min(1).max(50).default(10);

type ReviewRow = Prisma.ReviewItemGetPayload<object>;

function reviewDto(r: ReviewRow | null, extra?: { lessonId: string; title: string }) {
  if (!r) return null;
  return {
    conceptId: r.conceptId,
    questionId: r.questionId,
    stage: r.stage,
    wrongCount: r.wrongCount,
    dueAt: r.dueAt?.toISOString() ?? null,
    completed: r.completed,
    updatedAt: r.updatedAt.toISOString(),
    ...extra,
  };
}

function progressDto(p: Prisma.LessonProgressGetPayload<object> | null) {
  if (!p) return null;
  return {
    lessonVersionId: p.lessonVersionId,
    status: p.status,
    completedAt: p.completedAt?.toISOString() ?? null,
    updatedAt: p.updatedAt.toISOString(),
  };
}

@Injectable()
export class LearningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * 채점 트랜잭션 (명세 6장): 시도 고유 저장 → 채점 → 진도·복습 갱신.
   * 같은 clientAttemptId·같은 요청은 처음 결과를, 다른 요청은 409.
   * 고치는 행(시도·진도·복습)은 모두 그 사용자 것이라, 사용자별 advisory lock으로 한 줄로 세우고
   * READ COMMITTED로 돈다. Serializable은 잠금을 기다리는 동안 옛 스냅샷을 잡아 충돌이 반복됐다 (7단계 측정).
   * conceptId를 주면(복습 경로) 그 개념의 문제만 받는다.
   */
  submit(userId: string, body: unknown, conceptId?: string) {
    const input = parseInput(attemptSchema, body);
    const now = this.clock.now();
    return withRetry(() =>
      this.prisma.$transaction((tx) => this.submitTx(tx, userId, input, now, conceptId), {
        isolationLevel: 'ReadCommitted',
      }),
    );
  }

  private async submitTx(
    tx: Tx,
    userId: string,
    input: z.infer<typeof attemptSchema>,
    now: Date,
    conceptId: string | undefined,
  ) {
    // 같은 사용자의 제출을 하나씩 처리한다. 첫 문장이어야 이후 읽기가 앞 제출의 결과를 본다
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
    const prev = await tx.attempt.findUnique({
      where: { userId_clientAttemptId: { userId, clientAttemptId: input.clientAttemptId } },
      include: { question: { include: { lessonVersion: true } } },
    });
    if (prev) {
      const same =
        prev.questionId === input.questionId &&
        canonicalJson(prev.answerJson) === canonicalJson(input.answer);
      if (!same) throw conflict('ATTEMPT_CONFLICT', '이미 다른 답으로 제출한 시도입니다');
      return this.result(tx, userId, prev.id, prev.correct, prev.question, true);
    }

    const question = await tx.question.findUnique({
      where: { id: input.questionId },
      include: { lessonVersion: true },
    });
    if (!question || (conceptId && question.conceptId !== conceptId)) {
      throw notFound('문제를 찾을 수 없습니다');
    }
    const graded = grade(
      {
        questionId: question.id,
        version: question.lessonVersion.version,
        ruleVersion: question.ruleVersion,
        answerSpec: question.answerSpec as unknown as AnswerSpec,
        explanation: question.explanation,
      },
      input.answer,
    );
    const attempt = await tx.attempt.create({
      data: {
        userId,
        clientAttemptId: input.clientAttemptId,
        questionId: question.id,
        answerJson: input.answer,
        correct: graded.correct,
        ruleVersion: graded.ruleVersion,
        submittedAt: now,
      },
    });

    await this.updateProgress(tx, userId, question.lessonVersionId, now);

    const prevReview = await tx.reviewItem.findUnique({
      where: { userId_conceptId: { userId, conceptId: question.conceptId } },
    });
    const state: ReviewState | null = prevReview
      ? {
          stage: prevReview.stage,
          dueAt: prevReview.dueAt?.toISOString() ?? null,
          wrongCount: prevReview.wrongCount,
          completed: prevReview.completed,
          lastAttemptId: prevReview.lastAttemptId,
          updatedAt: prevReview.updatedAt.toISOString(),
        }
      : null;
    const next = transition(
      state,
      { attemptId: input.clientAttemptId, correct: graded.correct },
      now,
    );
    if (next) {
      const data = {
        questionId: question.id,
        stage: next.stage,
        wrongCount: next.wrongCount,
        dueAt: next.dueAt ? new Date(next.dueAt) : null,
        completed: next.completed,
        lastAttemptId: next.lastAttemptId,
        updatedAt: new Date(next.updatedAt),
      };
      await tx.reviewItem.upsert({
        where: { userId_conceptId: { userId, conceptId: question.conceptId } },
        update: data,
        create: { userId, conceptId: question.conceptId, ...data },
      });
    }
    return this.result(tx, userId, attempt.id, graded.correct, question, false);
  }

  /** 그 버전의 모든 문제를 한 번 이상 맞히면 완료. 완료는 되돌리지 않는다 (L10). */
  private async updateProgress(tx: Tx, userId: string, lessonVersionId: string, now: Date) {
    const key = { userId_lessonVersionId: { userId, lessonVersionId } };
    const prev = await tx.lessonProgress.findUnique({ where: key });
    if (prev?.status === 'completed') return;
    const [total, solved] = await Promise.all([
      tx.question.count({ where: { lessonVersionId } }),
      tx.attempt.findMany({
        where: { userId, correct: true, question: { lessonVersionId } },
        distinct: ['questionId'],
        select: { questionId: true },
      }),
    ]);
    const completed = total > 0 && solved.length >= total;
    const data = completed
      ? { status: 'completed' as const, completedAt: now, updatedAt: now }
      : { status: 'started' as const, updatedAt: now };
    await tx.lessonProgress.upsert({
      where: key,
      update: data,
      create: { userId, lessonVersionId, ...data },
    });
  }

  private async result(
    tx: Tx,
    userId: string,
    attemptId: string,
    correct: boolean,
    question: { id: string; conceptId: string; lessonVersionId: string; explanation: string },
    replayed: boolean,
  ) {
    const [progress, review] = await Promise.all([
      tx.lessonProgress.findUnique({
        where: { userId_lessonVersionId: { userId, lessonVersionId: question.lessonVersionId } },
      }),
      tx.reviewItem.findUnique({
        where: { userId_conceptId: { userId, conceptId: question.conceptId } },
      }),
    ]);
    return {
      attemptId,
      questionId: question.id,
      correct,
      explanation: question.explanation,
      replayed,
      progress: progressDto(progress),
      review: reviewDto(review),
    };
  }

  async progress(userId: string) {
    const rows = await this.prisma.lessonProgress.findMany({
      where: { userId },
      include: { lessonVersion: { include: { lesson: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((p) => ({
      ...progressDto(p)!,
      lessonId: p.lessonVersion.lesson.slug,
      version: p.lessonVersion.version,
    }));
  }

  /** 시청 시작만 기록한다. 완료는 채점으로만 바뀐다. */
  async markProgress(userId: string, versionId: string, body: unknown) {
    parseInput(progressSchema, body);
    if (!z.uuid().safeParse(versionId).success) throw notFound('강의 버전을 찾을 수 없습니다');
    const v = await this.prisma.lessonVersion.findUnique({ where: { id: versionId } });
    if (!v) throw notFound('강의 버전을 찾을 수 없습니다');
    const now = this.clock.now();
    const key = { userId_lessonVersionId: { userId, lessonVersionId: versionId } };
    const row = await withRetry(() =>
      this.prisma.lessonProgress.upsert({
        where: key,
        update: {},
        create: { userId, lessonVersionId: versionId, status: 'started', updatedAt: now },
      }),
    );
    return progressDto(row)!;
  }

  /** dueBefore가 있으면 그때까지 복습할 차례인 항목만, 없으면 전체(끝난 항목 포함). */
  async reviews(userId: string, query: unknown) {
    const { dueBefore } = parseInput(dueSchema, query);
    const rows = await this.prisma.reviewItem.findMany({
      where: {
        userId,
        ...(dueBefore ? { completed: false, dueAt: { lte: new Date(dueBefore) } } : {}),
      },
      include: { question: { include: { lessonVersion: { include: { lesson: true } } } } },
      orderBy: [{ dueAt: 'asc' }],
    });
    return rows.map((r) => {
      const v = r.question.lessonVersion;
      return reviewDto(r, {
        lessonId: v.lesson.slug,
        title: readLesson(v.bodyJson).title,
      })!;
    });
  }

  async attempts(userId: string, limitRaw: unknown) {
    const r = limitSchema.safeParse(limitRaw ?? undefined);
    if (!r.success) throw badRequest('limit은 1~50입니다');
    const rows = await this.prisma.attempt.findMany({
      where: { userId },
      orderBy: { submittedAt: 'desc' },
      take: r.data,
      include: { question: { include: { lessonVersion: { include: { lesson: true } } } } },
    });
    return rows.map((a) => {
      const v = a.question.lessonVersion;
      return {
        attemptId: a.id,
        questionId: a.questionId,
        lessonId: v.lesson.slug,
        title: readLesson(v.bodyJson).title,
        version: v.version,
        correct: a.correct,
        submittedAt: a.submittedAt.toISOString(),
      };
    });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, createdAt: true },
    });
    if (!user) throw notFound('사용자를 찾을 수 없습니다');
    const [attempts, correct, completed] = await Promise.all([
      this.prisma.attempt.count({ where: { userId } }),
      this.prisma.attempt.count({ where: { userId, correct: true } }),
      this.prisma.lessonProgress.findMany({
        where: { userId, status: 'completed' },
        select: { lessonVersion: { select: { lessonId: true } } },
      }),
    ]);
    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
      },
      stats: {
        attempts,
        correct,
        completedLessons: new Set(completed.map((c) => c.lessonVersion.lessonId)).size,
      },
    };
  }
}
