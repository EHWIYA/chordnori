import type { z } from 'zod';
import { badRequest } from './errors.js';

/** zod 스키마로 입력을 검사하고, 실패하면 400 + fieldErrors. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw badRequest(
    '입력값이 올바르지 않습니다',
    r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  );
}
