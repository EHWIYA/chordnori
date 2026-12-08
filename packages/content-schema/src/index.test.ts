import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, lessonStatusSchema } from './index.js';

describe('content-schema', () => {
  it('스키마 버전과 상태 값을 검증한다', () => {
    expect(SCHEMA_VERSION).toBe(1);
    expect(lessonStatusSchema.parse('published')).toBe('published');
    expect(lessonStatusSchema.safeParse('archived').success).toBe(false);
  });
});
