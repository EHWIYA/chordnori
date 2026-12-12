import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  MAX_PAYLOAD_BYTES,
  parseLessonJson,
  toPublicLesson,
  utf8ByteLength,
} from '@chordnori/content-schema';
import { describe, expect, it } from 'vitest';
import { generate, publish, validate } from './index.js';
import type { DraftInput } from './index.js';

/**
 * JSON fixture 계약 (contents/fixtures).
 * - sample-inputs.json → lessons/<id>.json: 초안 생성 → v1 배포 결과. 엔진이 바뀌면 이 테스트가 깨진다.
 * - invalid/<name>.json: 반드시 거부돼야 하는 payload와 기대 오류 위치(expected.json).
 * 갱신: UPDATE_FIXTURES=1 pnpm --filter @chordnori/content-engine test
 */
const root = fileURLToPath(new URL('../../../contents/fixtures/', import.meta.url));
const UPDATE = process.env.UPDATE_FIXTURES === '1';
const inputs = JSON.parse(readFileSync(`${root}sample-inputs.json`, 'utf8')) as DraftInput[];
const toJson = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

type Mutation = { path: string; mutate: (l: Record<string, unknown>) => void };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const steps = (l: Record<string, unknown>) => l.steps as { notes: number[]; caption: string }[];
const quiz = (l: Record<string, unknown>) => l.quiz as { options: string[]; answer: number };

/** 거부 fixture: c-major v1을 한 군데씩 망가뜨린다. */
const INVALID: Record<string, Mutation> = {
  'notes-off-formula': {
    path: 'steps.2.notes',
    mutate: (l) => (steps(l)[2]!.notes = [60, 63, 67]),
  },
  'draft-status': { path: 'status', mutate: (l) => (l.status = 'draft') },
  'duplicate-options': {
    path: 'quiz.options',
    mutate: (l) => (quiz(l).options[1] = quiz(l).options[0]!),
  },
  'blank-caption': { path: 'steps.0.caption', mutate: (l) => (steps(l)[0]!.caption = '  ') },
  'bad-id': { path: 'id', mutate: (l) => (l.id = 'c major') },
};

describe('샘플 강의 fixture', () => {
  it('샘플은 3~5개이고 ID가 겹치지 않는다', () => {
    expect(inputs.length).toBeGreaterThanOrEqual(3);
    expect(inputs.length).toBeLessThanOrEqual(5);
    expect(new Set(inputs.map((i) => i.id)).size).toBe(inputs.length);
  });

  it.each(inputs.map((i) => [i.id, i] as const))('%s: 생성 결과와 파일이 같다', (id, input) => {
    const file = `${root}lessons/${id}.json`;
    const lesson = publish(generate(input), 1);
    if (UPDATE) {
      mkdirSync(`${root}lessons`, { recursive: true });
      writeFileSync(file, toJson(lesson));
    }
    expect(readFileSync(file, 'utf8')).toBe(toJson(lesson));
  });

  it('lessons 폴더에 샘플 외 파일이 없다', () => {
    const files = readdirSync(`${root}lessons`).sort();
    expect(files).toEqual(inputs.map((i) => `${i.id}.json`).sort());
  });

  it.each(inputs.map((i) => [i.id] as const))('%s: 계약·공식·크기·공개 DTO를 통과한다', (id) => {
    const raw = readFileSync(`${root}lessons/${id}.json`, 'utf8');
    expect(utf8ByteLength(raw)).toBeLessThan(MAX_PAYLOAD_BYTES);
    const lesson = parseLessonJson(raw);
    expect(validate(lesson)).toEqual({ ok: true, lesson });
    expect(toPublicLesson(lesson).quiz).not.toHaveProperty('answer');
  });
});

describe('거부 fixture', () => {
  const base = publish(generate(inputs[0]!), 1) as unknown as Record<string, unknown>;

  if (UPDATE) {
    mkdirSync(`${root}invalid`, { recursive: true });
    const expected: Record<string, string> = {};
    for (const [name, { path, mutate }] of Object.entries(INVALID)) {
      const bad = clone(base);
      mutate(bad);
      writeFileSync(`${root}invalid/${name}.json`, toJson(bad));
      expected[name] = path;
    }
    writeFileSync(`${root}invalid/expected.json`, toJson(expected));
  }

  it('기대 오류 목록이 있다', () => {
    expect(existsSync(`${root}invalid/expected.json`)).toBe(true);
  });

  const expected = existsSync(`${root}invalid/expected.json`)
    ? (JSON.parse(readFileSync(`${root}invalid/expected.json`, 'utf8')) as Record<string, string>)
    : {};

  it.each(Object.entries(expected))('%s: %s에서 거부된다', (name, path) => {
    const r = validate(JSON.parse(readFileSync(`${root}invalid/${name}.json`, 'utf8')));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.map((e) => e.path)).toContain(path);
  });

  it('거부 fixture 목록이 테스트 정의와 같다', () => {
    expect(Object.keys(expected).sort()).toEqual(Object.keys(INVALID).sort());
  });
});
