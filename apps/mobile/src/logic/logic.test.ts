/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  attemptFromRow,
  attemptToRow,
  insertSql,
  migrationSql,
  named,
  reviewFromRow,
  reviewToRow,
} from '../guest/rows';
import { MIN_TOUCH, keyboardLayout } from './keyboard';
import { uuidV4 } from './uuid';

describe('keyboardLayout', () => {
  it('누를 수 있는 건반은 390px 화면에서도 흰건반 44px 이상이고 가로로 넘긴다', () => {
    const l = keyboardLayout(60, 358, 150, true);
    const whites = l.rects.filter((k) => !k.black);
    expect(whites).toHaveLength(14);
    expect(Math.min(...whites.map((k) => k.w))).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(l.scrolls).toBe(true);
    expect(l.width).toBe(14 * 44);
  });

  it('보기 전용 건반은 화면 폭에 맞춘다', () => {
    const l = keyboardLayout(60, 358, 110, false);
    expect(l.scrolls).toBe(false);
    expect(l.width).toBeCloseTo(358);
  });

  it('검은건반은 두 흰건반 사이에 걸치고 더 짧다', () => {
    const l = keyboardLayout(60, 616, 150, true);
    const cs = l.rects.find((k) => k.midi === 61)!;
    const d = l.rects.find((k) => k.midi === 62)!;
    expect(cs.black).toBe(true);
    expect(cs.x).toBeLessThan(d.x);
    expect(cs.x + cs.w).toBeGreaterThan(d.x);
    expect(cs.h).toBeLessThan(d.h);
  });
});

describe('uuidV4', () => {
  it('서버가 받는 UUID v4 형식이다', () => {
    for (let i = 0; i < 50; i++) {
      expect(uuidV4()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      );
    }
  });
  it('같은 난수열이면 같은 값', () => {
    const seq = () => {
      let n = 0;
      return () => (n = (n * 9301 + 49297) % 233280) / 233280;
    };
    expect(uuidV4(seq())).toBe(uuidV4(seq()));
  });
});

describe('SQLite 행 변환', () => {
  it('시도 기록을 0/1로 저장하고 그대로 되돌린다', () => {
    const a = {
      clientAttemptId: 'a1',
      lessonId: 'c-major',
      version: 1,
      questionId: 'q-uuid',
      answer: { type: 'pitch-set' as const, notes: [60, 64, 67] },
      correct: true,
      ruleVersion: 2,
      explanation: 'e',
      at: '2026-12-16T00:00:00.000Z',
    };
    expect(attemptToRow(a).correct).toBe(1);
    expect(attemptFromRow(attemptToRow(a))).toEqual(a);
  });

  it('복습 기록도 왕복한다', () => {
    const r = {
      conceptKey: 'c-major',
      lessonId: 'c-major',
      version: 1,
      stage: 0,
      dueAt: null,
      wrongCount: 1,
      completed: false,
      lastAttemptId: 'a1',
      updatedAt: '2026-12-16T00:00:00.000Z',
    };
    expect(reviewFromRow(reviewToRow(r))).toEqual(r);
  });

  it('이름 붙은 매개변수로 INSERT 문을 만든다', () => {
    const row = { a: 1, b: null };
    expect(insertSql('t', row, 'INSERT OR REPLACE')).toBe(
      'INSERT OR REPLACE INTO t (a, b) VALUES ($a, $b)',
    );
    expect(named(row)).toEqual({ $a: 1, $b: null });
  });
});

describe('게스트 SQLite 스키마 (node:sqlite로 실제 실행)', () => {
  const V1 = `
CREATE TABLE attempts (
  client_attempt_id TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL, version INTEGER NOT NULL, choice INTEGER NOT NULL,
  correct INTEGER NOT NULL, rule_version INTEGER NOT NULL, explanation TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE progress (lesson_key TEXT PRIMARY KEY NOT NULL, lesson_id TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, completed_at TEXT, updated_at TEXT NOT NULL);
CREATE TABLE reviews (concept_key TEXT PRIMARY KEY NOT NULL, lesson_id TEXT NOT NULL, version INTEGER NOT NULL, stage INTEGER NOT NULL, due_at TEXT, wrong_count INTEGER NOT NULL, completed INTEGER NOT NULL, last_attempt_id TEXT NOT NULL, updated_at TEXT NOT NULL);
INSERT INTO attempts VALUES ('a1', 'c-major', 1, 2, 1, 2, 'e', '2026-12-16T00:00:00.000Z');
PRAGMA user_version = 1;`;
  const userVersion = (db: DatabaseSync) =>
    (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

  it('새 DB는 최신 스키마로 만들고, 최신이면 할 일이 없다', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(migrationSql(0)!);
    expect(userVersion(db)).toBe(SCHEMA_VERSION);
    expect(migrationSql(SCHEMA_VERSION)).toBeNull();
    const row = attemptToRow({
      clientAttemptId: 'x',
      lessonId: 'l',
      version: 1,
      questionId: 'q',
      answer: { type: 'ox', value: true },
      correct: true,
      ruleVersion: 2,
      explanation: 'e',
      at: '2026-12-16T00:00:00.000Z',
    });
    db.prepare(insertSql('attempts', row, 'INSERT')).run(named(row));
    expect(attemptFromRow(db.prepare('SELECT * FROM attempts').get() as never).answer).toEqual({
      type: 'ox',
      value: true,
    });
  });

  it('스키마 1의 보기 번호를 객관식 답 JSON으로 옮긴다', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(V1);
    db.exec(migrationSql(1)!);
    expect(userVersion(db)).toBe(2);
    const a = attemptFromRow(db.prepare('SELECT * FROM attempts').get() as never);
    expect(a).toMatchObject({
      clientAttemptId: 'a1',
      questionId: '',
      answer: { type: 'choice', index: 2 },
      correct: true,
    });
  });

  it('모르는 버전은 거부한다', () => {
    expect(() => migrationSql(99)).toThrow();
  });
});
