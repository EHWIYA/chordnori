import { z } from 'zod';

export const SCHEMA_VERSION = 1 as const;

export const lessonStatusSchema = z.enum(['draft', 'published']);
export type LessonStatus = z.infer<typeof lessonStatusSchema>;

/** 45초 숏츠의 구간 경계(초)와 구간 종류 (명세 4장). */
export const STEP_TIMES = [0, 5, 15, 30, 40, 45] as const;
export const STEP_KINDS = ['질문', '원리', '시각화', '소리', '정리'] as const;
export const LESSON_DURATION = 45 as const;

/** 초기 payload 상한 128KB (UTF-8 바이트). */
export const MAX_PAYLOAD_BYTES = 128 * 1024;

export const CHORD_TYPES = ['Major', 'Minor', 'dim', 'aug', 'Maj7', 'm7', '7', 'm7♭5'] as const;

/** 6챕터 이름 (강의 chapter 0~5의 순서, 프로토타입 Learn v0.4 커리큘럼). */
export const CHAPTER_TITLES = [
  '음악 기초',
  '기본 코드',
  '5도권',
  '코드 전위',
  '7th 코드',
  '코드 진행',
] as const;

/** 공백만이 아닌 1~max자 문자열 (프로토타입 cnText). */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length > 0, '내용이 비어 있습니다');

const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const stepSchema = z.object({
  start: z.number(),
  end: z.number(),
  kind: z.enum(STEP_KINDS),
  caption: text(500),
  notes: z.array(int(0, 127)).min(1),
});
export type LessonStep = z.infer<typeof stepSchema>;

export const quizSchema = z
  .object({
    prompt: text(300),
    options: z.array(text(160)).length(4),
    answer: int(0, 3),
    explanation: text(500),
  })
  .refine((q) => new Set(q.options).size === q.options.length, {
    message: '보기가 중복되었습니다',
    path: ['options'],
  });
export type LessonQuiz = z.infer<typeof quizSchema>;

const lessonFields = {
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/u, 'ID는 영문·숫자·_·- 1~100자입니다'),
  title: text(120),
  chapter: int(0, 5),
  root: int(0, 11),
  type: z.enum(CHORD_TYPES),
  visual: z.enum(['piano', 'circle']),
  dir: z.union([z.literal(-1), z.literal(1)]),
  duration: z.literal(LESSON_DURATION),
  steps: z
    .array(stepSchema)
    .length(STEP_KINDS.length)
    .superRefine((steps, ctx) => {
      steps.forEach((s, i) => {
        if (s.start !== STEP_TIMES[i] || s.end !== STEP_TIMES[i + 1] || s.kind !== STEP_KINDS[i]) {
          ctx.addIssue({
            code: 'custom',
            message: `${i + 1}번째 구간은 ${STEP_TIMES[i]}~${STEP_TIMES[i + 1]}초 '${STEP_KINDS[i]}'이어야 합니다`,
            path: [i],
          });
        }
      });
    }),
};
const versionFields = {
  version: int(1, 2_147_483_647),
  status: z.literal('published'),
};

/**
 * 배포된 강의 payload 계약 (schemaVersion 1).
 * 구조 규칙은 프로토타입 cnValidate와 같다. notes가 화성학 공식과 일치하는지는
 * music-engine을 쓰는 content-engine의 validate가 확인한다.
 */
export const lessonSchema = z.object({ ...lessonFields, quiz: quizSchema, ...versionFields });
export type Lesson = z.infer<typeof lessonSchema>;

/** 검수·배포 전 초안 (Studio 저장본). 배포본과 같은 모양이고 버전이 없다. */
export const draftSchema = z.object({
  ...lessonFields,
  quiz: quizSchema,
  status: z.literal('draft'),
});
export type LessonDraft = z.infer<typeof draftSchema>;

/** 공개 DTO: 정답·해설을 빼고, 섞여 들어오면 거부한다. */
export const publicQuizSchema = z.strictObject({
  prompt: text(300),
  options: z.array(text(160)).length(4),
});
export const publicLessonSchema = z.object({
  ...lessonFields,
  quiz: publicQuizSchema,
  ...versionFields,
});
export type PublicLesson = z.infer<typeof publicLessonSchema>;

export function toPublicLesson(lesson: Lesson): PublicLesson {
  const { prompt, options } = lesson.quiz;
  return { ...lesson, quiz: { prompt, options: [...options] } };
}

/** 문자열의 UTF-8 바이트 수 (플랫폼 API 없이 계산). */
export function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** JSON 문자열을 크기 → 문법 → 계약 순으로 검증한다. */
export function parseLessonJson(json: string): Lesson {
  if (utf8ByteLength(json) > MAX_PAYLOAD_BYTES) {
    throw new RangeError('강의 payload가 128KB를 넘습니다');
  }
  return lessonSchema.parse(JSON.parse(json));
}

// ───────────────────────── schemaVersion 2 ─────────────────────────

/**
 * 강의 계약 schemaVersion 2 (출시 계약, 명세 4장).
 * - 주제(topic): 코드 하나·5도권만이 아니라 음정·음계·조표·전위·진행까지 표현한다.
 * - 문제(questions): 강의마다 여러 문제, 유형은 객관식·OX·구성음 고르기·최저음 고르기.
 * v1 payload는 upgradeLesson으로 v2로 바꿔 읽는다 (배포본은 바꾸지 않는다).
 */
export const SCHEMA_VERSION_2 = 2 as const;

const pc = int(0, 11);
const quality = z.enum(CHORD_TYPES);

export const topicSchema = z.discriminatedUnion('kind', [
  /** 흰건반 일곱 음 이름. */
  z.object({ kind: z.literal('naturals') }),
  /** 두 음 사이 음정 (반음 1~12). */
  z.object({ kind: z.literal('interval'), root: pc, semitones: int(1, 12) }),
  z.object({ kind: z.literal('scale'), root: pc, mode: z.enum(['major', 'minor']) }),
  z.object({ kind: z.literal('chord'), root: pc, quality }),
  z.object({ kind: z.literal('inversion'), root: pc, quality, inversion: int(0, 3) }),
  z.object({ kind: z.literal('circle'), root: pc, dir: z.union([z.literal(-1), z.literal(1)]) }),
  /** 메이저 조의 조표. */
  z.object({ kind: z.literal('keysig'), root: pc }),
  /** 메이저 ↔ 나란한 단조. */
  z.object({ kind: z.literal('relative'), root: pc }),
  /** 메이저 조의 다이어토닉 3화음. */
  z.object({ kind: z.literal('diatonic'), root: pc }),
  /** I → IV 공통음 보이스 리딩. */
  z.object({ kind: z.literal('voicelead'), root: pc }),
  /** 7th 코드의 3음·7음 (가이드 톤). */
  z.object({
    kind: z.literal('guidetones'),
    root: pc,
    quality: z.enum(['Maj7', 'm7', '7', 'm7♭5']),
  }),
  /** 조성 안 화음 기능: 토닉(1)·서브도미넌트(4)·도미넌트(5). */
  z.object({
    kind: z.literal('function'),
    root: pc,
    degree: z.union([z.literal(1), z.literal(4), z.literal(5)]),
  }),
  /** 메이저 조의 화음 진행 (도수 2~6개). */
  z.object({ kind: z.literal('progression'), root: pc, degrees: z.array(int(1, 7)).min(2).max(6) }),
]);
export type Topic = z.infer<typeof topicSchema>;
export type TopicKind = Topic['kind'];

const qid = z.string().regex(/^q[1-9][0-9]?$/u, '문제 ID는 q1~q99입니다');

export const questionSchema = z.discriminatedUnion('type', [
  z
    .object({
      id: qid,
      type: z.literal('choice'),
      prompt: text(300),
      options: z.array(text(160)).length(4),
      answer: int(0, 3),
      explanation: text(500),
    })
    .refine((q) => new Set(q.options).size === 4, {
      message: '보기가 중복되었습니다',
      path: ['options'],
    }),
  z.object({
    id: qid,
    type: z.literal('ox'),
    prompt: text(300),
    answer: z.boolean(),
    explanation: text(500),
  }),
  z
    .object({
      id: qid,
      type: z.literal('pitch-set'),
      prompt: text(300),
      answer: z.array(pc).min(1).max(12),
      explanation: text(500),
    })
    .refine((q) => new Set(q.answer).size === q.answer.length, {
      message: '정답 음이 중복되었습니다',
      path: ['answer'],
    }),
  z.object({
    id: qid,
    type: z.literal('bass'),
    prompt: text(300),
    answer: pc,
    explanation: text(500),
  }),
]);
export type Question = z.infer<typeof questionSchema>;

const stepsV2 = z
  .array(stepSchema)
  .length(STEP_KINDS.length)
  .superRefine((ss, ctx) => {
    ss.forEach((s, i) => {
      if (s.start !== STEP_TIMES[i] || s.end !== STEP_TIMES[i + 1] || s.kind !== STEP_KINDS[i]) {
        ctx.addIssue({
          code: 'custom',
          message: `${i + 1}번째 구간은 ${STEP_TIMES[i]}~${STEP_TIMES[i + 1]}초 '${STEP_KINDS[i]}'이어야 합니다`,
          path: [i],
        });
      }
    });
  });

const questions = z
  .array(questionSchema)
  .min(1)
  .max(10)
  .refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, {
    message: '문제 ID가 중복되었습니다',
  });

const fieldsV2 = {
  schemaVersion: z.literal(SCHEMA_VERSION_2),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/u, 'ID는 영문·숫자·_·- 1~100자입니다'),
  title: text(120),
  chapter: int(0, 5),
  topic: topicSchema,
  duration: z.literal(LESSON_DURATION),
  steps: stepsV2,
  questions,
};

export const lessonV2Schema = z.object({
  ...fieldsV2,
  version: int(1, 2_147_483_647),
  status: z.literal('published'),
});
export type LessonV2 = z.infer<typeof lessonV2Schema>;

export const draftV2Schema = z.object({ ...fieldsV2, status: z.literal('draft') });
export type DraftV2 = z.infer<typeof draftV2Schema>;

/** 공개 문제 DTO: 정답·해설 없음. 객관식만 보기가 있다. */
export interface PublicQuestion {
  id: string;
  type: Question['type'];
  prompt: string;
  options: string[];
}
export interface PublicLessonV2 extends Omit<LessonV2, 'questions'> {
  questions: PublicQuestion[];
}

export const OX_OPTIONS = ['맞다 (O)', '아니다 (X)'] as const;

export function toPublicQuestion(q: Question): PublicQuestion {
  return {
    id: q.id,
    type: q.type,
    prompt: q.prompt,
    options: q.type === 'choice' ? [...q.options] : q.type === 'ox' ? [...OX_OPTIONS] : [],
  };
}

export function toPublicLessonV2(l: LessonV2): PublicLessonV2 {
  return { ...l, questions: l.questions.map(toPublicQuestion) };
}

/** v1 주제 → v2 주제. */
export const topicOfV1 = (l: Pick<Lesson, 'visual' | 'root' | 'type' | 'dir'>): Topic =>
  l.visual === 'circle'
    ? { kind: 'circle', root: l.root, dir: l.dir }
    : { kind: 'chord', root: l.root, quality: l.type };

function upgradeFields<T extends Lesson | LessonDraft>(l: T) {
  const { visual: _v, root: _r, type: _t, dir: _d, quiz, schemaVersion: _s, ...rest } = l;
  return {
    ...rest,
    schemaVersion: SCHEMA_VERSION_2,
    topic: topicOfV1(l),
    questions: [{ id: 'q1', type: 'choice' as const, ...quiz }],
  };
}

/** v1 배포본을 v2 모양으로 읽는다 (명세 4장: 기존 v1 payload adapter 유지). */
export const upgradeLesson = (l: Lesson): LessonV2 => upgradeFields(l) as LessonV2;
export const upgradeDraft = (l: LessonDraft): DraftV2 => upgradeFields(l) as DraftV2;

/** 저장된 배포본(v1 또는 v2)을 v2로 읽는다. 계약에 맞지 않으면 예외. */
export function readLesson(raw: unknown): LessonV2 {
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version === SCHEMA_VERSION_2) return lessonV2Schema.parse(raw);
  return upgradeLesson(lessonSchema.parse(raw));
}

/** 저장된 초안(v1 또는 v2)을 v2로 읽는다. 계약에 맞지 않으면 예외. */
export function readDraft(raw: unknown): DraftV2 {
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version === SCHEMA_VERSION_2) return draftV2Schema.parse(raw);
  return upgradeDraft(draftSchema.parse(raw));
}

/** JSON 문자열을 크기 → 문법 → v2 계약 순으로 검증한다. */
export function parseLessonV2Json(json: string): LessonV2 {
  if (utf8ByteLength(json) > MAX_PAYLOAD_BYTES)
    throw new RangeError('강의 payload가 128KB를 넘습니다');
  return lessonV2Schema.parse(JSON.parse(json));
}
