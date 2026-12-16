import { describe, expect, it } from 'vitest';
import { ApiClient, ApiError } from './index.js';
import type { FetchLike, TokenStore } from './index.js';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
  credentials?: string;
}

/** 경로별 응답을 차례로 돌려주는 가짜 fetch. */
function fakeFetch(routes: Record<string, { status: number; body?: unknown }[]>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : undefined });
    const key = `${init.method} ${url}`;
    const r = routes[key]?.shift();
    if (!r) throw new Error(`예상하지 못한 요청: ${key}`);
    return {
      ok: r.status < 400,
      status: r.status,
      text: async () => (r.body === undefined ? '' : JSON.stringify(r.body)),
    };
  };
  return { fetch, calls };
}

const session = (n: number) => ({
  user: { id: 'u1', email: 'a@example.test', role: 'learner' },
  accessToken: `access-${n}`,
  accessExpiresAt: '2026-12-16T00:15:00.000Z',
});

describe('ApiClient (web)', () => {
  it('CSRF 헤더를 붙이고 같은 출처 쿠키를 쓴다', async () => {
    const f = fakeFetch({ 'POST /api/v1/auth/login': [{ status: 200, body: session(1) }] });
    const c = new ApiClient({ fetch: f.fetch });
    await c.login('a@example.test', 'pw-12345678');
    expect(f.calls[0]).toMatchObject({
      headers: { 'x-chordnori-csrf': '1', 'content-type': 'application/json' },
      credentials: 'same-origin',
    });
    expect(c.current?.accessToken).toBe('access-1');
  });

  it('access가 만료(401)되면 refresh 한 번 뒤 다시 보낸다', async () => {
    const f = fakeFetch({
      'POST /api/v1/auth/login': [{ status: 200, body: session(1) }],
      'GET /api/v1/me': [
        { status: 401, body: { code: 'UNAUTHORIZED', message: 'x' } },
        { status: 200, body: { ok: 1 } },
      ],
      'POST /api/v1/auth/refresh': [{ status: 200, body: session(2) }],
    });
    const c = new ApiClient({ fetch: f.fetch });
    await c.login('a@example.test', 'pw-12345678');
    await expect(c.me()).resolves.toEqual({ ok: 1 });
    expect(f.calls.at(-1)!.headers.authorization).toBe('Bearer access-2');
  });

  it('동시에 refresh가 필요해도 한 번만 보낸다', async () => {
    const f = fakeFetch({
      'POST /api/v1/auth/refresh': [{ status: 200, body: session(3) }],
      'GET /api/v1/progress': [
        { status: 200, body: [] },
        { status: 200, body: [] },
      ],
    });
    const c = new ApiClient({ fetch: f.fetch });
    await Promise.all([c.progress(), c.progress()]);
    expect(f.calls.filter((x) => x.url.endsWith('/refresh'))).toHaveLength(1);
  });

  it('refresh가 401이면 게스트로 돌아가고 세션 변경을 알린다', async () => {
    const seen: unknown[] = [];
    const expired = { status: 401, body: { code: 'UNAUTHORIZED', message: 'x' } };
    const f = fakeFetch({ 'POST /api/v1/auth/refresh': [expired, expired] });
    const c = new ApiClient({ fetch: f.fetch, onSession: (s) => seen.push(s) });
    await expect(c.restore()).resolves.toBeNull();
    expect(seen).toEqual([null]);
    // 로그인이 필요한 요청은 세션을 한 번 더 확인한 뒤 401로 끝난다 (요청 자체는 보내지 않는다)
    await expect(c.reviews()).rejects.toMatchObject({ status: 401 });
    expect(f.calls.map((x) => x.url)).toEqual(['/api/v1/auth/refresh', '/api/v1/auth/refresh']);
  });

  it('로그인 표시 쿠키가 없으면 refresh를 보내지 않는다', async () => {
    const f = fakeFetch({});
    const c = new ApiClient({ fetch: f.fetch, hasSession: () => false });
    await expect(c.restore()).resolves.toBeNull();
    expect(f.calls).toEqual([]);
  });

  it('서버 오류 본문을 ApiError로 바꾼다', async () => {
    const f = fakeFetch({
      'POST /api/v1/guest/grade': [
        {
          status: 400,
          body: {
            code: 'VALIDATION_FAILED',
            message: '입력',
            requestId: 'r1',
            fieldErrors: [{ path: 'answer.index', message: 'x' }],
          },
        },
      ],
    });
    const c = new ApiClient({ fetch: f.fetch });
    const e = await c.gradeGuest('q', { type: 'choice', index: 9 }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', requestId: 'r1' });
  });

  it('네트워크 실패는 status 0', async () => {
    const c = new ApiClient({
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(c.chapters()).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('경로 조각을 인코딩한다', async () => {
    const f = fakeFetch({ 'GET /api/v1/lessons/a%2Fb': [{ status: 200, body: {} }] });
    await new ApiClient({ fetch: f.fetch }).lesson('a/b');
    expect(f.calls[0]!.url).toBe('/api/v1/lessons/a%2Fb');
  });
});

describe('ApiClient (mobile)', () => {
  function memoryStore(initial: string | null = null): TokenStore & { value: string | null } {
    return {
      value: initial,
      async get() {
        return this.value;
      },
      async set(t) {
        this.value = t;
      },
    };
  }

  it('refresh 토큰을 본문으로 보내고 보관소에 회전 결과를 저장한다', async () => {
    const store = memoryStore('old');
    const f = fakeFetch({
      'POST https://api.example.test/api/v1/auth/refresh': [
        { status: 200, body: { ...session(1), refreshToken: 'new' } },
      ],
    });
    const c = new ApiClient({
      baseUrl: 'https://api.example.test/',
      mode: 'mobile',
      tokenStore: store,
      fetch: f.fetch,
    });
    await c.restore();
    expect(f.calls[0]).toMatchObject({
      body: { refreshToken: 'old' },
      headers: { 'x-chordnori-client': 'mobile' },
      credentials: 'omit',
    });
    expect(store.value).toBe('new');
  });

  it('보관된 토큰이 없으면 요청 없이 게스트', async () => {
    const f = fakeFetch({});
    const c = new ApiClient({ mode: 'mobile', tokenStore: memoryStore(), fetch: f.fetch });
    await expect(c.restore()).resolves.toBeNull();
    expect(f.calls).toEqual([]);
  });

  it('로그아웃하면 보관소를 비운다', async () => {
    const store = memoryStore('t');
    const f = fakeFetch({ 'POST /api/v1/auth/logout': [{ status: 204 }] });
    const c = new ApiClient({ mode: 'mobile', tokenStore: store, fetch: f.fetch });
    await c.logout();
    expect(store.value).toBeNull();
  });

  it('보관소 없이 mobile 모드는 만들 수 없다', () => {
    expect(() => new ApiClient({ mode: 'mobile' })).toThrow();
  });
});
