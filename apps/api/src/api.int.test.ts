/* eslint-disable @typescript-eslint/no-explicit-any -- HTTP 응답 본문을 그대로 검사한다 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * 운영 API 통합 테스트: 실제 PostgreSQL에 마이그레이션을 적용하고 HTTP로 호출한다.
 * TEST_DATABASE_URL이 없으면 건너뛴다. CI는 REQUIRE_DB_TESTS=1로 건너뛰기를 실패로 만든다.
 * 이 DB의 모든 행을 지우므로 개발 DB가 아닌 전용 DB를 쓴다.
 */
const DB = process.env.TEST_DATABASE_URL;
if (!DB && process.env.REQUIRE_DB_TESTS === '1') {
  throw new Error('REQUIRE_DB_TESTS=1인데 TEST_DATABASE_URL이 없습니다');
}

const repo = fileURLToPath(new URL('../../../', import.meta.url));
/** 출시 커리큘럼 30강 (v2) + 스키마 1 샘플 하나 (변환기 확인용, ID만 바꿈). */
const publishedDir = `${repo}contents/published/`;
const order = (
  JSON.parse(readFileSync(`${repo}contents/curriculum.json`, 'utf8')) as { id: string }[]
).map((x) => x.id);
const fixtures = readdirSync(publishedDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(publishedDir + f, 'utf8')) as Fixture)
  .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
const legacy = {
  ...JSON.parse(readFileSync(`${repo}contents/fixtures/lessons/c-major.json`, 'utf8')),
  id: 'legacy-c-major',
};
const cMajor = fixtures.find((f) => f.id === 'c-major')!;
const q1 = cMajor.questions[0] as Extract<FixtureQuestion, { type: 'choice' }>;

type FixtureQuestion =
  | {
      id: string;
      type: 'choice';
      prompt: string;
      options: string[];
      answer: number;
      explanation: string;
    }
  | { id: string; type: 'ox'; prompt: string; answer: boolean; explanation: string }
  | { id: string; type: 'pitch-set'; prompt: string; answer: number[]; explanation: string }
  | { id: string; type: 'bass'; prompt: string; answer: number; explanation: string };
interface Fixture {
  id: string;
  title: string;
  chapter: number;
  steps: { caption: string; notes: number[] }[];
  questions: FixtureQuestion[];
}

/** 배포본의 정답으로 맞는 답을 만든다 (테스트에서만 정답을 안다). */
function rightAnswer(q: FixtureQuestion) {
  switch (q.type) {
    case 'choice':
      return { type: 'choice', index: q.answer };
    case 'ox':
      return { type: 'ox', value: q.answer };
    case 'pitch-set':
      return { type: 'pitch-set', notes: q.answer.map((pc) => 60 + pc) };
    case 'bass':
      return { type: 'bass', note: 48 + q.answer };
  }
}
interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

const ADMIN = { email: 'admin@example.test', password: 'admin-pass-1234' };
const T0 = new Date('2026-12-16T00:00:00.000Z');
const DAY = 86_400_000;

describe.skipIf(!DB)('API 통합 (PostgreSQL)', () => {
  let app: INestApplication;
  let base = '';
  let prisma: any;
  let clock: { now: () => Date };

  async function call<T = any>(
    method: string,
    path: string,
    opts: { body?: unknown; token?: string; headers?: Record<string, string>; raw?: string } = {},
  ): Promise<Res<T>> {
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.body !== undefined || opts.raw !== undefined)
      headers['content-type'] = 'application/json';
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const r = await fetch(base + path, {
      method,
      headers,
      body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
  }

  const refreshCookie = (r: Res) =>
    r.headers
      .getSetCookie()
      .find((c) => c.startsWith('cn_refresh='))!
      .split(';')[0]!;

  async function signup(email = `u-${randomUUID()}@example.test`) {
    const r = await call('POST', '/api/v1/auth/register', {
      body: { email, password: 'learner-pass-1' },
    });
    expect(r.status).toBe(201);
    return {
      token: r.body.accessToken as string,
      cookie: refreshCookie(r),
      id: r.body.user.id as string,
    };
  }

  async function login(creds = ADMIN) {
    const r = await call('POST', '/api/v1/auth/login', { body: creds });
    expect(r.status).toBe(200);
    return r.body.accessToken as string;
  }

  async function questionsOf(id: string, version = 1) {
    const r = await call('GET', `/api/v1/lessons/${id}/versions/${version}/questions`);
    expect(r.status).toBe(200);
    return r.body as { id: string; type: string; prompt: string; options: string[] }[];
  }
  const questionOf = async (id: string, version = 1) => (await questionsOf(id, version))[0]!;

  /** 강의의 모든 문제를 맞힌다 (진도 완료 조건). */
  async function solveAll(token: string, lesson: Fixture) {
    const qs = await questionsOf(lesson.id);
    for (const [i, q] of qs.entries()) {
      const r = await call('POST', '/api/v1/attempts', {
        token,
        body: {
          clientAttemptId: randomUUID(),
          questionId: q.id,
          answer: rightAnswer(lesson.questions[i]!),
        },
      });
      expect(r.body.correct).toBe(true);
    }
  }

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: DB,
      DATABASE_URL_UNPOOLED: DB,
      NODE_ENV: 'test',
      JWT_SECRET: 'test-only-secret-0123456789abcdef0123456789',
      AUTH_RATE_LIMIT: '1000',
      GRADE_RATE_LIMIT: '1000', // 150문항 전체 채점을 한 번에 돌린다
      COOKIE_SECURE: 'false',
    });
    const cwd = fileURLToPath(new URL('../', import.meta.url));
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd,
      env: process.env,
      stdio: 'pipe',
      shell: process.platform === 'win32',
    });

    const { PrismaService } = await import('./prisma.service.js');
    const { importLessons } = await import('./content/importer.js');
    const { hashPassword } = await import('./password.js');
    const { createApp } = await import('./create-app.js');
    const { Clock } = await import('./common/clock.js');
    prisma = new PrismaService();
    await prisma.$executeRawUnsafe(
      'TRUNCATE users, sessions, chapters, concepts, lessons, lesson_drafts, content_reviews, lesson_versions, questions, attempts, lesson_progress, review_items, audit_events CASCADE',
    );
    await importLessons(prisma, [...fixtures, legacy]);
    await prisma.user.create({
      data: { email: ADMIN.email, passwordHash: await hashPassword(ADMIN.password), role: 'admin' },
    });

    app = await createApp();
    clock = app.get(Clock);
    clock.now = () => T0;
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('공통', () => {
    it('health는 DB 버전을 준다', async () => {
      const r = await call('GET', '/health');
      expect(r.status).toBe(200);
      expect(r.body.db).toMatch(/^18\./u);
    });

    it('오류는 {code, message, requestId} 형식이고 요청 ID 헤더와 같다', async () => {
      const r = await call('GET', '/api/v1/lessons/no-such-lesson');
      expect(r.status).toBe(404);
      expect(r.body).toMatchObject({ code: 'NOT_FOUND', message: expect.any(String) });
      expect(r.body.requestId).toBe(r.headers.get('x-request-id'));
    });

    it('잘못된 JSON은 400', async () => {
      const r = await call('POST', '/api/v1/auth/login', { raw: '{"email":' });
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('BAD_REQUEST');
    });

    it('OpenAPI 경로와 api-client ROUTES가 같다 (계약)', async () => {
      const { ROUTES } = await import('@chordnori/api-client');
      const r = await fetch(`${base}/docs-json`);
      expect(r.status).toBe(200);
      const doc = (await r.json()) as { paths: Record<string, Record<string, unknown>> };
      const served = Object.entries(doc.paths)
        .flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`))
        .filter((x) => x !== 'GET /health')
        .sort();
      expect(served).toEqual(ROUTES.map(([m, p]) => `${m} ${p}`).sort());
    });
  });

  describe('공개 콘텐츠 (L02 · S04)', () => {
    it('챕터 6개와 배포된 31강(커리큘럼 30강 + 변환 샘플)을 준다', async () => {
      const r = await call('GET', '/api/v1/chapters');
      expect(r.status).toBe(200);
      expect(r.body.map((c: any) => c.title)).toEqual([
        '음악 기초',
        '기본 코드',
        '5도권',
        '코드 전위',
        '7th 코드',
        '코드 진행',
      ]);
      const ids = r.body.flatMap((c: any) =>
        c.concepts.flatMap((k: any) => k.lessons.map((l: any) => l.id)),
      );
      expect([...ids].sort()).toEqual([...fixtures.map((f) => f.id), legacy.id].sort());
      expect(ids.slice(0, 5)).toEqual(order.slice(0, 5));
      const first = r.body[0].concepts[0].lessons[0];
      expect(first).toMatchObject({
        topic: { kind: 'naturals' },
        visual: 'piano',
        questionCount: 5,
      });
      expect(first).not.toHaveProperty('questions');
    });

    it('스키마 1 배포본은 v2로 바꿔 배포하고 문제 하나를 만든다', async () => {
      const v = await call('GET', '/api/v1/lessons/legacy-c-major/versions/1');
      expect(v.body.lesson).toMatchObject({
        schemaVersion: 2,
        topic: { kind: 'chord', root: 0, quality: 'Major' },
      });
      expect(v.body.lesson.questions).toHaveLength(1);
      const row = await prisma.lessonVersion.findFirst({
        where: { lesson: { slug: 'legacy-c-major' } },
      });
      expect(row.schemaVersion).toBe(2);
    });

    it('장면 payload와 문제에는 정답·해설이 없다', async () => {
      const v = await call('GET', '/api/v1/lessons/c-major/versions/1');
      expect(v.status).toBe(200);
      expect(v.body.lesson.questions[0]).toEqual({
        id: 'q1',
        type: 'choice',
        prompt: q1.prompt,
        options: q1.options,
      });
      // 해설 문구는 자막(정리 구간)과 겹칠 수 있으므로 문제 DTO에만 없는지 본다
      const publicQs = JSON.stringify(v.body.lesson.questions);
      for (const q of cMajor.questions) expect(publicQs).not.toContain(q.explanation);
      expect(publicQs).not.toContain('explanation');
      expect(JSON.stringify(v.body.lesson.questions)).not.toContain('"answer"');
      expect(v.body.checksum).toMatch(/^[0-9a-f]{64}$/u);
      const q = await call('GET', '/api/v1/lessons/c-major/versions/1/questions');
      expect(q.body.map((x: any) => x.type)).toEqual(cMajor.questions.map((x) => x.type));
      expect(Object.keys(q.body[0]).sort()).toEqual(['id', 'options', 'prompt', 'type']);
      expect(q.body.find((x: any) => x.type === 'ox').options).toEqual(['맞다 (O)', '아니다 (X)']);
    });

    it('없는 버전은 404', async () => {
      expect((await call('GET', '/api/v1/lessons/c-major/versions/9')).status).toBe(404);
      expect((await call('GET', '/api/v1/lessons/c-major/versions/abc')).status).toBe(404);
    });

    it('게스트 채점은 정답 여부와 해설만 주고 저장하지 않는다', async () => {
      const q = await questionOf('c-major');
      const before = await prisma.attempt.count();
      const right = await call('POST', '/api/v1/guest/grade', {
        body: { questionId: q.id, answer: { type: 'choice', index: q1.answer } },
      });
      expect(right.body).toMatchObject({ correct: true, explanation: q1.explanation });
      const wrong = await call('POST', '/api/v1/guest/grade', {
        body: { questionId: q.id, answer: { type: 'choice', index: (q1.answer + 1) % 4 } },
      });
      expect(wrong.body.correct).toBe(false);
      expect(await prisma.attempt.count()).toBe(before);
    });

    it('OX·구성음·최저음 문제도 서버가 채점한다 (30강 전체 150문항)', async () => {
      let graded = 0;
      for (const lesson of fixtures) {
        const qs = await questionsOf(lesson.id);
        expect(qs).toHaveLength(lesson.questions.length);
        for (const [i, q] of qs.entries()) {
          const r = await call('POST', '/api/v1/guest/grade', {
            body: { questionId: q.id, answer: rightAnswer(lesson.questions[i]!) },
          });
          expect(r.body.correct, `${lesson.id} ${q.type}`).toBe(true);
          graded++;
        }
      }
      expect(graded).toBeGreaterThanOrEqual(150);
      const wk = fixtures.find((f) => f.id === 'white-keys')!;
      const live = await questionsOf('white-keys');
      const oxAt = wk.questions.findIndex((q) => q.type === 'ox');
      const oxWrong = await call('POST', '/api/v1/guest/grade', {
        body: {
          questionId: live[oxAt]!.id,
          answer: { type: 'ox', value: !(wk.questions[oxAt] as { answer: boolean }).answer },
        },
      });
      expect(oxWrong.body.correct).toBe(false);
      const setAt = wk.questions.findIndex((q) => q.type === 'pitch-set');
      const partial = (wk.questions[setAt] as { answer: number[] }).answer.slice(1);
      const setWrong = await call('POST', '/api/v1/guest/grade', {
        body: {
          questionId: live[setAt]!.id,
          answer: { type: 'pitch-set', notes: partial.map((pc) => 60 + pc) },
        },
      });
      expect(setWrong.body.correct).toBe(false);
    });

    it('형식이 다른 답은 400', async () => {
      const q = await questionOf('c-major');
      const r = await call('POST', '/api/v1/guest/grade', {
        body: { questionId: q.id, answer: { type: 'bass', note: 60 } },
      });
      expect(r.status).toBe(400);
      const bad = await call('POST', '/api/v1/guest/grade', {
        body: { questionId: q.id, answer: { type: 'choice', index: 7 } },
      });
      expect(bad.status).toBe(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      expect(bad.body.fieldErrors[0].path).toBe('answer.index');
    });
  });

  describe('인증 (L01)', () => {
    it('가입하면 refresh는 HttpOnly·SameSite=Strict 쿠키로만 준다', async () => {
      const r = await call('POST', '/api/v1/auth/register', {
        body: { email: '  New.User@Example.TEST ', password: 'learner-pass-1' },
      });
      expect(r.status).toBe(201);
      expect(r.body.user).toMatchObject({ email: 'new.user@example.test', role: 'learner' });
      expect(r.body).not.toHaveProperty('refreshToken');
      const cookie = r.headers.getSetCookie().find((c) => c.startsWith('cn_refresh='))!;
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('Path=/api/v1/auth');
      const flag = r.headers.getSetCookie().find((c) => c.startsWith('cn_session='))!;
      expect(flag).toMatch(/^cn_session=1; Path=\/; /u);
      expect(flag).not.toContain('HttpOnly');
      const user = await prisma.user.findUnique({ where: { email: 'new.user@example.test' } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/u);
    });

    it('같은 이메일은 409, 짧은 비밀번호는 400', async () => {
      const email = `dup-${randomUUID()}@example.test`;
      await signup(email);
      const dup = await call('POST', '/api/v1/auth/register', {
        body: { email, password: 'learner-pass-1' },
      });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('EMAIL_TAKEN');
      const short = await call('POST', '/api/v1/auth/register', {
        body: { email: 'x@example.test', password: 'short' },
      });
      expect(short.status).toBe(400);
      expect(short.body.fieldErrors.map((f: any) => f.path)).toEqual(['password']);
    });

    it('틀린 비밀번호와 없는 계정은 같은 401', async () => {
      const a = await call('POST', '/api/v1/auth/login', {
        body: { email: ADMIN.email, password: 'wrong-password' },
      });
      const b = await call('POST', '/api/v1/auth/login', {
        body: { email: 'none@example.test', password: 'wrong-password' },
      });
      expect([a.status, b.status]).toEqual([401, 401]);
      expect(a.body.message).toBe(b.body.message);
    });

    it('쿠키 refresh는 CSRF 헤더가 있어야 하고, 회전 후 옛 토큰을 다시 쓰면 모든 세션을 끊는다', async () => {
      const s = await signup();
      const noHeader = await call('POST', '/api/v1/auth/refresh', {
        headers: { cookie: s.cookie },
      });
      expect(noHeader.status).toBe(403);
      const csrf = { 'x-chordnori-csrf': '1' };
      const r1 = await call('POST', '/api/v1/auth/refresh', {
        headers: { cookie: s.cookie, ...csrf },
      });
      expect(r1.status).toBe(200);
      const next = refreshCookie(r1);
      expect(next).not.toBe(s.cookie);
      const reuse = await call('POST', '/api/v1/auth/refresh', {
        headers: { cookie: s.cookie, ...csrf },
      });
      expect(reuse.status).toBe(401);
      const afterTheft = await call('POST', '/api/v1/auth/refresh', {
        headers: { cookie: next, ...csrf },
      });
      expect(afterTheft.status).toBe(401);
    });

    it('모바일은 본문으로 refresh를 주고받고, 로그아웃하면 refresh가 막힌다', async () => {
      const mobile = { 'x-chordnori-client': 'mobile' };
      const r = await call('POST', '/api/v1/auth/register', {
        headers: mobile,
        body: { email: `m-${randomUUID()}@example.test`, password: 'learner-pass-1' },
      });
      expect(r.body.refreshToken).toEqual(expect.any(String));
      expect(r.headers.getSetCookie()).toEqual([]);
      const rotated = await call('POST', '/api/v1/auth/refresh', {
        headers: mobile,
        body: { refreshToken: r.body.refreshToken },
      });
      expect(rotated.status).toBe(200);
      const out = await call('POST', '/api/v1/auth/logout', {
        headers: mobile,
        body: { refreshToken: rotated.body.refreshToken },
      });
      expect(out.status).toBe(204);
      const after = await call('POST', '/api/v1/auth/refresh', {
        headers: mobile,
        body: { refreshToken: rotated.body.refreshToken },
      });
      expect(after.status).toBe(401);
    });

    it('위조·만료된 access 토큰은 401', async () => {
      expect((await call('GET', '/api/v1/me', { token: 'abc.def.ghi' })).status).toBe(401);
      expect((await call('GET', '/api/v1/me')).status).toBe(401);
    });
  });

  describe('채점 트랜잭션 (L07 · L08 · L09 · L10)', () => {
    it('오답 → 복습 stage 0 즉시, 정답 → 완료 + 1일 뒤 복습', async () => {
      const u = await signup();
      const q = await questionOf('c-major');
      const wrongId = randomUUID();
      const wrong = await call('POST', '/api/v1/attempts', {
        token: u.token,
        body: {
          clientAttemptId: wrongId,
          questionId: q.id,
          answer: { type: 'choice', index: (q1.answer + 1) % 4 },
        },
      });
      expect(wrong.status).toBe(200);
      expect(wrong.body).toMatchObject({
        correct: false,
        explanation: q1.explanation,
        replayed: false,
        progress: { status: 'started' },
        review: { stage: 0, wrongCount: 1, dueAt: T0.toISOString(), completed: false },
      });

      clock.now = () => new Date(T0.getTime() + 60_000);
      const right = await call('POST', '/api/v1/attempts', {
        token: u.token,
        body: {
          clientAttemptId: randomUUID(),
          questionId: q.id,
          answer: { type: 'choice', index: q1.answer },
        },
      });
      // 다섯 문제를 모두 맞혀야 완료. 같은 시각의 추가 정답은 복습 단계를 더 올리지 않는다
      expect(right.body).toMatchObject({ correct: true, progress: { status: 'started' } });
      const qs = await questionsOf('c-major');
      let last: Res | undefined;
      for (const [i, other] of qs.entries()) {
        if (i === 0) continue;
        last = await call('POST', '/api/v1/attempts', {
          token: u.token,
          body: {
            clientAttemptId: randomUUID(),
            questionId: other.id,
            answer: rightAnswer(cMajor.questions[i]!),
          },
        });
      }
      clock.now = () => T0;
      expect(last!.body).toMatchObject({
        correct: true,
        progress: { status: 'completed' },
        review: { stage: 1, dueAt: new Date(T0.getTime() + 60_000 + DAY).toISOString() },
      });

      const due = await call(
        'GET',
        `/api/v1/reviews?dueBefore=${encodeURIComponent(new Date(T0.getTime() + 2 * DAY).toISOString())}`,
        {
          token: u.token,
        },
      );
      expect(due.body.map((r: any) => r.lessonId)).toEqual(['c-major']);
      const notYet = await call(
        'GET',
        `/api/v1/reviews?dueBefore=${encodeURIComponent(T0.toISOString())}`,
        {
          token: u.token,
        },
      );
      expect(notYet.body).toEqual([]);
      const me = await call('GET', '/api/v1/me', { token: u.token });
      expect(me.body.stats).toEqual({ attempts: 6, correct: 5, completedLessons: 1 });
    });

    it('같은 시도는 같은 결과(재처리 안 함), 다른 답은 409', async () => {
      const u = await signup();
      const q = await questionOf('a-minor');
      const body = {
        clientAttemptId: randomUUID(),
        questionId: q.id,
        answer: { type: 'choice', index: 0 },
      };
      const first = await call('POST', '/api/v1/attempts', { token: u.token, body });
      const again = await call('POST', '/api/v1/attempts', { token: u.token, body });
      expect(again.body).toMatchObject({
        attemptId: first.body.attemptId,
        correct: first.body.correct,
        replayed: true,
      });
      expect(again.body.review).toEqual(first.body.review);
      const other = await call('POST', '/api/v1/attempts', {
        token: u.token,
        body: { ...body, answer: { type: 'choice', index: 1 } },
      });
      expect(other.status).toBe(409);
      expect(other.body.code).toBe('ATTEMPT_CONFLICT');
      expect(await prisma.attempt.count({ where: { userId: u.id } })).toBe(1);
    });

    it('같은 시도를 동시에 여러 번 보내도 한 번만 기록한다', async () => {
      const u = await signup();
      const q = await questionOf('g-dominant-7');
      const body = {
        clientAttemptId: randomUUID(),
        questionId: q.id,
        answer: { type: 'choice', index: 2 },
      };
      const results = await Promise.all(
        Array.from({ length: 6 }, () => call('POST', '/api/v1/attempts', { token: u.token, body })),
      );
      expect(results.map((r) => r.status)).toEqual(Array(6).fill(200));
      expect(new Set(results.map((r) => r.body.attemptId)).size).toBe(1);
      expect(await prisma.attempt.count({ where: { userId: u.id } })).toBe(1);
      const review = await prisma.reviewItem.findMany({ where: { userId: u.id } });
      expect(review.length).toBeLessThanOrEqual(1);
      if (review[0]) expect(review[0].wrongCount).toBe(1);
    });

    it('같은 사용자가 서로 다른 시도를 동시에 보내도 모두 처리한다 (직렬화 충돌을 500으로 내지 않음)', async () => {
      const u = await signup();
      const qs = await questionsOf('c-major');
      const results = await Promise.all(
        Array.from({ length: 16 }, (_, i) =>
          call('POST', '/api/v1/attempts', {
            token: u.token,
            body: {
              clientAttemptId: randomUUID(),
              questionId: qs[0]!.id,
              answer: { type: 'choice', index: i % 4 },
            },
          }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual(Array(16).fill(200));
      expect(await prisma.attempt.count({ where: { userId: u.id } })).toBe(16);
      const review = await prisma.reviewItem.findFirstOrThrow({ where: { userId: u.id } });
      expect(review.wrongCount).toBe(12);
    });

    it('다른 사용자의 기록은 보이지 않는다', async () => {
      const a = await signup();
      const b = await signup();
      const q = await questionOf('circle-c-up');
      await call('POST', '/api/v1/attempts', {
        token: a.token,
        body: {
          clientAttemptId: randomUUID(),
          questionId: q.id,
          answer: { type: 'choice', index: 3 },
        },
      });
      for (const path of ['/api/v1/progress', '/api/v1/reviews', '/api/v1/attempts']) {
        expect((await call('GET', path, { token: b.token })).body).toEqual([]);
      }
      // 같은 clientAttemptId라도 사용자별로 따로 센다
      const shared = randomUUID();
      const ra = await call('POST', '/api/v1/attempts', {
        token: a.token,
        body: { clientAttemptId: shared, questionId: q.id, answer: { type: 'choice', index: 0 } },
      });
      const rb = await call('POST', '/api/v1/attempts', {
        token: b.token,
        body: { clientAttemptId: shared, questionId: q.id, answer: { type: 'choice', index: 1 } },
      });
      expect([ra.status, rb.status]).toEqual([200, 200]);
      expect(rb.body.replayed).toBe(false);
    });

    it('진도: 시청 시작만 기록하고 완료는 되돌리지 않는다', async () => {
      const u = await signup();
      const v = await call('GET', '/api/v1/lessons/c-major/versions/1');
      const put = await call('PUT', `/api/v1/progress/${v.body.versionId}`, {
        token: u.token,
        body: { status: 'started' },
      });
      expect(put.body.status).toBe('started');
      const cheat = await call('PUT', `/api/v1/progress/${v.body.versionId}`, {
        token: u.token,
        body: { status: 'completed' },
      });
      expect(cheat.status).toBe(400);
      await solveAll(u.token, cMajor);
      const again = await call('PUT', `/api/v1/progress/${v.body.versionId}`, {
        token: u.token,
        body: { status: 'started' },
      });
      expect(again.body.status).toBe('completed');
      expect(
        (
          await call('PUT', `/api/v1/progress/${randomUUID()}`, {
            token: u.token,
            body: { status: 'started' },
          })
        ).status,
      ).toBe(404);
    });

    it('복습 채점은 그 개념의 문제만 받는다', async () => {
      const u = await signup();
      const cm = await call('GET', '/api/v1/lessons/c-major');
      const other = await questionOf('a-minor');
      const r = await call('POST', `/api/v1/reviews/${cm.body.conceptId}/attempts`, {
        token: u.token,
        body: {
          clientAttemptId: randomUUID(),
          questionId: other.id,
          answer: { type: 'choice', index: 0 },
        },
      });
      expect(r.status).toBe(404);
      const own = await questionOf('c-major');
      const ok = await call('POST', `/api/v1/reviews/${cm.body.conceptId}/attempts`, {
        token: u.token,
        body: {
          clientAttemptId: randomUUID(),
          questionId: own.id,
          answer: { type: 'choice', index: (q1.answer + 1) % 4 },
        },
      });
      expect(ok.body.review).toMatchObject({ stage: 0, conceptId: cm.body.conceptId });
    });
  });

  describe('관리자 초안 → 검수 → 배포 (S01~S04)', () => {
    const input = {
      id: 'd-minor-test',
      title: 'D 마이너 코드',
      chapter: 1,
      topic: { kind: 'chord', root: 2, quality: 'Minor' },
    };

    it('권한: 토큰 없음 401, 학습자 403', async () => {
      expect((await call('GET', '/api/v1/admin/lessons')).status).toBe(401);
      const u = await signup();
      const r = await call('GET', '/api/v1/admin/lessons', { token: u.token });
      expect(r.status).toBe(403);
    });

    it('전체 흐름과 충돌·미검수·변경 없음·이전 버전 조회', async () => {
      const token = await login();
      const created = await call('POST', '/api/v1/admin/lessons', { token, body: input });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        revision: 1,
        review: null,
        validation: { ok: true },
        latestVersion: null,
      });
      expect((await call('POST', '/api/v1/admin/lessons', { token, body: input })).status).toBe(
        409,
      );

      // 미배포 초안은 공개되지 않는다
      expect((await call('GET', `/api/v1/lessons/${input.id}`)).status).toBe(404);

      const noReview = await call('POST', `/api/v1/admin/lessons/${input.id}/publish`, {
        token,
        body: { expectedRevision: 1 },
      });
      expect(noReview.status).toBe(409);
      expect(noReview.body.code).toBe('REVIEW_INCOMPLETE');

      const checks = { theory: true, captions: true, answer: true, copyright: true };
      const partial = await call('POST', `/api/v1/admin/lessons/${input.id}/review`, {
        token,
        body: { revision: 1, checks: { ...checks, copyright: false } },
      });
      expect(partial.body.review.checks.copyright).toBe(false);
      expect(
        (
          await call('POST', `/api/v1/admin/lessons/${input.id}/publish`, {
            token,
            body: { expectedRevision: 1 },
          })
        ).body.code,
      ).toBe('REVIEW_INCOMPLETE');

      await call('POST', `/api/v1/admin/lessons/${input.id}/review`, {
        token,
        body: { revision: 1, checks },
      });
      // 초안을 고치면 검수가 무효가 된다
      const draft = structuredClone(created.body.draft);
      draft.steps[0].caption = 'D 마이너 코드는 어떤 소리일까요?';
      const stale = await call('PUT', `/api/v1/admin/lessons/${input.id}/draft`, {
        token,
        body: { expectedRevision: 9, draft },
      });
      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe('REVISION_CONFLICT');
      const saved = await call('PUT', `/api/v1/admin/lessons/${input.id}/draft`, {
        token,
        body: { expectedRevision: 1, draft },
      });
      expect(saved.body).toMatchObject({ revision: 2, review: null });
      expect(
        (
          await call('POST', `/api/v1/admin/lessons/${input.id}/review`, {
            token,
            body: { revision: 1, checks },
          })
        ).status,
      ).toBe(409);
      await call('POST', `/api/v1/admin/lessons/${input.id}/review`, {
        token,
        body: { revision: 2, checks },
      });

      const v1 = await call('POST', `/api/v1/admin/lessons/${input.id}/publish`, {
        token,
        body: { expectedRevision: 2 },
      });
      expect(v1.status).toBe(201);
      expect(v1.body).toMatchObject({
        version: 1,
        checksum: expect.stringMatching(/^[0-9a-f]{64}$/u),
      });
      expect((await call('GET', `/api/v1/lessons/${input.id}`)).body).toMatchObject({
        latestVersion: 1,
        title: input.title,
      });

      const same = await call('POST', `/api/v1/admin/lessons/${input.id}/publish`, {
        token,
        body: { expectedRevision: 2 },
      });
      expect(same.body.code).toBe('NO_CHANGES');

      draft.steps[4].caption = '정리: D Minor = D · F · A. 퀴즈로 확인해요.';
      await call('PUT', `/api/v1/admin/lessons/${input.id}/draft`, {
        token,
        body: { expectedRevision: 2, draft },
      });
      await call('POST', `/api/v1/admin/lessons/${input.id}/review`, {
        token,
        body: { revision: 3, checks },
      });
      const v2 = await call('POST', `/api/v1/admin/lessons/${input.id}/publish`, {
        token,
        body: { expectedRevision: 3 },
      });
      expect(v2.body.version).toBe(2);

      const old = await call('GET', `/api/v1/lessons/${input.id}/versions/1`);
      const latest = await call('GET', `/api/v1/lessons/${input.id}/versions/2`);
      expect(old.body.lesson.steps[4].caption).not.toBe(latest.body.lesson.steps[4].caption);
      expect(old.body.latestVersion).toBe(2);
      const history = await call('GET', `/api/v1/admin/lessons/${input.id}/versions`, { token });
      expect(history.body.map((h: any) => h.version)).toEqual([2, 1]);
      expect(history.body[0].publishedBy).toBe(ADMIN.email);
    });

    it('공식과 다른 음표는 배포 실패하고 아무것도 남기지 않는다 (rollback)', async () => {
      const token = await login();
      const id = 'e-minor-broken';
      const created = await call('POST', '/api/v1/admin/lessons', {
        token,
        body: { ...input, id, topic: { ...input.topic, root: 4 } },
      });
      const draft = structuredClone(created.body.draft);
      draft.steps[2].notes = [64, 67, 70];
      const saved = await call('PUT', `/api/v1/admin/lessons/${id}/draft`, {
        token,
        body: { expectedRevision: 1, draft },
      });
      expect(saved.body.validation.ok).toBe(false);
      await call('POST', `/api/v1/admin/lessons/${id}/review`, {
        token,
        body: {
          revision: 2,
          checks: { theory: true, captions: true, answer: true, copyright: true },
        },
      });
      const r = await call('POST', `/api/v1/admin/lessons/${id}/publish`, {
        token,
        body: { expectedRevision: 2 },
      });
      expect(r.status).toBe(400);
      expect(r.body.fieldErrors[0].path).toBe('steps.2.notes');
      const lesson = await prisma.lesson.findUnique({
        where: { slug: id },
        include: { versions: true },
      });
      expect(lesson.latestPublishedVersion).toBeNull();
      expect(lesson.versions).toEqual([]);
    });

    it('배포본은 DB에서도 바꾸거나 지울 수 없다', async () => {
      const v = await prisma.lessonVersion.findFirstOrThrow();
      await expect(
        prisma.lessonVersion.update({ where: { id: v.id }, data: { checksum: 'x' } }),
      ).rejects.toThrow();
      await expect(prisma.lessonVersion.delete({ where: { id: v.id } })).rejects.toThrow();
      const q = await prisma.question.findFirstOrThrow();
      await expect(
        prisma.question.update({ where: { id: q.id }, data: { prompt: 'x' } }),
      ).rejects.toThrow();
    });

    it('복구 점검: 정상 DB는 문제 0건, 배포본이 바뀌면 checksum 불일치를 잡는다', async () => {
      const { verifyRestore } = await import('./ops/verify-restore.js');
      const ok = await verifyRestore(prisma);
      expect(ok.problems).toEqual([]);
      expect(ok.counts.lesson_versions).toBe(ok.versions);
      expect(ok.counts.questions).toBeGreaterThanOrEqual(150);
      expect(Object.keys(ok.counts)).toHaveLength(13);

      // 트리거를 잠시 끈 트랜잭션 안에서 배포본을 바꾸고, 점검 뒤 되돌린다
      const v = await prisma.lessonVersion.findFirstOrThrow({
        where: { lesson: { slug: 'c-major' } },
      });
      const report = await prisma
        .$transaction(async (tx: any) => {
          await tx.$executeRawUnsafe(
            'ALTER TABLE lesson_versions DISABLE TRIGGER lesson_versions_immutable',
          );
          await tx.$executeRaw`UPDATE lesson_versions SET checksum = ${'0'.repeat(64)} WHERE id = ${v.id}::uuid`;
          const r = await verifyRestore(tx);
          throw Object.assign(new Error('rollback'), { report: r });
        })
        .catch((e: { report?: unknown }) => e.report as { problems: string[] });
      expect(report.problems).toEqual([`checksum 불일치: lesson_versions ${v.id}`]);
      expect((await verifyRestore(prisma)).problems).toEqual([]);
    });

    it('시드를 다시 돌려도 내용이 같으면 새 버전을 만들지 않는다', async () => {
      const { importLessons } = await import('./content/importer.js');
      const again = await importLessons(prisma, [...fixtures, legacy]);
      expect(again.every((r) => r.action === 'unchanged' && r.version === 1)).toBe(true);
    });
  });
});
