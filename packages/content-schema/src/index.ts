import { z } from 'zod';

export const SCHEMA_VERSION = 1 as const;

export const lessonStatusSchema = z.enum(['draft', 'published']);
export type LessonStatus = z.infer<typeof lessonStatusSchema>;
