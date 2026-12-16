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
