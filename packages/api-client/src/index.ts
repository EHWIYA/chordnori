import type { LessonDraft, PublicLesson } from '@chordnori/content-schema';

/** HTTP 클라이언트·DTO (명세 7장 `/api/v1`). 서버 응답 모양과 같게 유지하고, 계약 테스트가 경로를 OpenAPI와 맞춘다. */

export type Role = 'learner' | 'admin';
export interface User {
  id: string;
  email: string;
  role: Role;
}
export interface Session {
  user: User;
  accessToken: string;
  accessExpiresAt: string;
}
interface SessionResponse extends Session {
  refreshToken?: string;
  refreshExpiresAt?: string;
}

export interface LessonSummary {
  id: string;
  title: string;
  chapter: number;
  root: number;
  type: PublicLesson['type'];
  visual: PublicLesson['visual'];
  dir: PublicLesson['dir'];
  version: number;
  versionId: string;
  publishedAt: string;
}
export interface ChapterDto {
  id: string;
  slug: string;
  title: string;
  sortOrder: number;
  concepts: {
    id: string;
    slug: string;
    title: string;
    sortOrder: number;
    lessons: LessonSummary[];
  }[];
}
export interface LessonMeta extends LessonSummary {
  conceptId: string;
  latestVersion: number;
}
export interface VersionPayload {
  versionId: string;
  conceptId: string;
  latestVersion: number;
  checksum: string;
  lesson: PublicLesson;
}
export interface QuestionDto {
  id: string;
  type: 'choice' | 'pitch-set' | 'bass' | 'ox';
  prompt: string;
  options: string[];
}
export type Answer =
  | { type: 'choice'; index: number }
  | { type: 'pitch-set'; notes: number[] }
  | { type: 'bass'; note: number };

export interface GradeDto {
  questionId: string;
  correct: boolean;
  explanation: string;
  ruleVersion: number;
}
export interface ProgressDto {
  lessonVersionId: string;
  status: 'started' | 'completed';
  completedAt: string | null;
  updatedAt: string;
}
export interface ReviewDto {
  conceptId: string;
  questionId: string;
  stage: number;
  wrongCount: number;
  dueAt: string | null;
  completed: boolean;
  updatedAt: string;
}
export interface ReviewItemDto extends ReviewDto {
  lessonId: string;
  title: string;
}
export interface AttemptResult {
  attemptId: string;
  questionId: string;
  correct: boolean;
  explanation: string;
  replayed: boolean;
  progress: ProgressDto | null;
  review: ReviewDto | null;
}
export interface AttemptItem {
  attemptId: string;
  questionId: string;
  lessonId: string;
  title: string;
  version: number;
  correct: boolean;
  submittedAt: string;
}
export interface MeDto {
  user: User & { createdAt: string };
  stats: { attempts: number; correct: number; completedLessons: number };
}

export interface DraftInput {
  id: string;
  title: string;
  chapter: number;
  root: number;
  type: LessonDraft['type'];
  visual: LessonDraft['visual'];
  dir: LessonDraft['dir'];
}
export interface ReviewChecks {
  theory: boolean;
  captions: boolean;
  answer: boolean;
  copyright: boolean;
}
export interface AdminLessonRow {
  id: string;
  title: string;
  chapter: number;
  revision: number | null;
  reviewed: boolean;
  latestVersion: number | null;
  updatedAt: string;
}
export interface AdminLessonDetail {
  id: string;
  revision: number;
  draft: LessonDraft;
  updatedAt: string;
  review: { revision: number; checks: ReviewChecks; reviewedAt: string } | null;
  validation: { ok: boolean; errors: { path: string; message: string }[] };
  latestVersion: number | null;
  versions: { version: number; versionId: string; checksum: string; publishedAt: string }[];
}
export interface PublishResult {
  versionId: string;
  version: number;
  checksum: string;
}
export interface VersionHistoryItem {
  version: number;
  versionId: string;
  schemaVersion: number;
  checksum: string;
  publishedAt: string;
  publishedBy: string;
}

/** 클라이언트가 부르는 모든 경로. 서버 OpenAPI 문서와 같아야 한다 (계약 테스트). */
export const ROUTES = [
  ['POST', '/api/v1/auth/register'],
  ['POST', '/api/v1/auth/login'],
  ['POST', '/api/v1/auth/refresh'],
  ['POST', '/api/v1/auth/logout'],
  ['GET', '/api/v1/chapters'],
  ['GET', '/api/v1/lessons/{id}'],
  ['GET', '/api/v1/lessons/{id}/versions/{version}'],
  ['GET', '/api/v1/lessons/{id}/versions/{version}/questions'],
  ['POST', '/api/v1/guest/grade'],
  ['POST', '/api/v1/attempts'],
  ['GET', '/api/v1/attempts'],
  ['GET', '/api/v1/progress'],
  ['PUT', '/api/v1/progress/{versionId}'],
  ['GET', '/api/v1/reviews'],
  ['POST', '/api/v1/reviews/{conceptId}/attempts'],
  ['GET', '/api/v1/me'],
  ['GET', '/api/v1/admin/lessons'],
  ['POST', '/api/v1/admin/lessons'],
  ['GET', '/api/v1/admin/lessons/{id}'],
  ['PUT', '/api/v1/admin/lessons/{id}/draft'],
  ['POST', '/api/v1/admin/lessons/{id}/generate'],
  ['POST', '/api/v1/admin/lessons/{id}/review'],
  ['POST', '/api/v1/admin/lessons/{id}/publish'],
  ['GET', '/api/v1/admin/lessons/{id}/versions'],
] as const;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly fieldErrors?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** 플랫폼 fetch의 최소 모양 (DOM·Node 타입에 묶이지 않게). */
export interface FetchResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}
export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    credentials?: 'same-origin' | 'omit' | 'include';
  },
) => Promise<FetchResponse>;

/** 모바일 refresh 토큰 보관소 (Expo SecureStore 등). 웹은 HttpOnly 쿠키를 쓰므로 필요 없다. */
export interface TokenStore {
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

export interface ApiClientOptions {
  /** 웹은 같은 출처 프록시라 '' (기본값), 모바일은 API 주소. */
  baseUrl?: string;
  /** 'web': refresh를 쿠키로, 'mobile': 본문과 tokenStore로. */
  mode?: 'web' | 'mobile';
  tokenStore?: TokenStore;
  fetch?: FetchLike;
  /** 로그인 상태가 바뀔 때 (로그아웃·세션 만료 포함). */
  onSession?: (session: Session | null) => void;
  /** 웹: 저장된 로그인이 있을 수 있는지 (서버가 주는 `cn_session` 표시 쿠키). false면 refresh를 보내지 않는다. */
  hasSession?: () => boolean;
}

type Method = 'GET' | 'POST' | 'PUT';
const enc = encodeURIComponent;

export class ApiClient {
  private session: Session | null = null;
  private refreshing: Promise<Session | null> | null = null;
  private readonly base: string;
  private readonly mode: 'web' | 'mobile';
  private readonly doFetch: FetchLike;

  constructor(private readonly opts: ApiClientOptions = {}) {
    this.base = (opts.baseUrl ?? '').replace(/\/$/u, '');
    this.mode = opts.mode ?? 'web';
    this.doFetch =
      opts.fetch ??
      ((url, init) => (globalThis as unknown as { fetch: FetchLike }).fetch(url, init));
    if (this.mode === 'mobile' && !opts.tokenStore)
      throw new Error('mobile 모드는 tokenStore가 필요합니다');
  }

  get current(): Session | null {
    return this.session;
  }

  private setSession(s: Session | null) {
    this.session = s;
    this.opts.onSession?.(s);
  }

  private async raw<T>(method: Method, path: string, body?: unknown, auth = false): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.mode === 'mobile') headers['x-chordnori-client'] = 'mobile';
    else headers['x-chordnori-csrf'] = '1';
    if (auth && this.session) headers.authorization = `Bearer ${this.session.accessToken}`;
    let res: FetchResponse;
    try {
      res = await this.doFetch(this.base + path, {
        method,
        headers,
        credentials: this.mode === 'web' ? 'same-origin' : 'omit',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'NETWORK', '서버에 연결할 수 없습니다');
    }
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const e = (data ?? {}) as {
        code?: string;
        message?: string;
        requestId?: string;
        fieldErrors?: ApiError['fieldErrors'];
      };
      throw new ApiError(
        res.status,
        e.code ?? 'HTTP_ERROR',
        e.message ?? `요청 실패 (${res.status})`,
        e.requestId,
        e.fieldErrors,
      );
    }
    return data as T;
  }

  /** 로그인이 필요한 요청. access가 만료됐으면 한 번 refresh하고 다시 보낸다. */
  private async authed<T>(method: Method, path: string, body?: unknown): Promise<T> {
    if (!this.session) await this.restore();
    if (!this.session) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요합니다');
    try {
      return await this.raw<T>(method, path, body, true);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      const s = await this.restore(true);
      if (!s) throw e;
      return this.raw<T>(method, path, body, true);
    }
  }

  private async accept(r: SessionResponse): Promise<Session> {
    if (this.mode === 'mobile') await this.opts.tokenStore!.set(r.refreshToken ?? null);
    const s: Session = {
      user: r.user,
      accessToken: r.accessToken,
      accessExpiresAt: r.accessExpiresAt,
    };
    this.setSession(s);
    return s;
  }

  // ── 인증 ──
  async register(email: string, password: string) {
    return this.accept(
      await this.raw<SessionResponse>('POST', '/api/v1/auth/register', { email, password }),
    );
  }

  async login(email: string, password: string) {
    return this.accept(
      await this.raw<SessionResponse>('POST', '/api/v1/auth/login', { email, password }),
    );
  }

  /** 저장된 refresh로 세션을 되살린다. 없거나 만료되면 null (게스트). 동시에 여러 번 불러도 한 번만 보낸다. */
  restore(force = false): Promise<Session | null> {
    if (this.session && !force) return Promise.resolve(this.session);
    this.refreshing ??= (async () => {
      try {
        let body: unknown;
        if (this.mode === 'mobile') {
          const token = await this.opts.tokenStore!.get();
          if (!token) return this.clear();
          body = { refreshToken: token };
        } else if (this.opts.hasSession && !this.opts.hasSession()) {
          return this.clear();
        }
        return await this.accept(
          await this.raw<SessionResponse>('POST', '/api/v1/auth/refresh', body),
        );
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return this.clear();
        throw e;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  async logout(): Promise<void> {
    try {
      const body =
        this.mode === 'mobile' ? { refreshToken: await this.opts.tokenStore!.get() } : undefined;
      await this.raw('POST', '/api/v1/auth/logout', body);
    } finally {
      await this.clear();
    }
  }

  private async clear(): Promise<null> {
    if (this.mode === 'mobile') await this.opts.tokenStore!.set(null);
    this.setSession(null);
    return null;
  }

  // ── 공개 콘텐츠 ──
  chapters() {
    return this.raw<ChapterDto[]>('GET', '/api/v1/chapters');
  }
  lesson(id: string) {
    return this.raw<LessonMeta>('GET', `/api/v1/lessons/${enc(id)}`);
  }
  version(id: string, version: number) {
    return this.raw<VersionPayload>('GET', `/api/v1/lessons/${enc(id)}/versions/${version}`);
  }
  questions(id: string, version: number) {
    return this.raw<QuestionDto[]>(
      'GET',
      `/api/v1/lessons/${enc(id)}/versions/${version}/questions`,
    );
  }
  gradeGuest(questionId: string, answer: Answer) {
    return this.raw<GradeDto>('POST', '/api/v1/guest/grade', { questionId, answer });
  }

  // ── 학습 (로그인) ──
  submitAttempt(clientAttemptId: string, questionId: string, answer: Answer) {
    return this.authed<AttemptResult>('POST', '/api/v1/attempts', {
      clientAttemptId,
      questionId,
      answer,
    });
  }
  submitReview(conceptId: string, clientAttemptId: string, questionId: string, answer: Answer) {
    return this.authed<AttemptResult>('POST', `/api/v1/reviews/${enc(conceptId)}/attempts`, {
      clientAttemptId,
      questionId,
      answer,
    });
  }
  attempts(limit = 10) {
    return this.authed<AttemptItem[]>('GET', `/api/v1/attempts?limit=${limit}`);
  }
  progress() {
    return this.authed<(ProgressDto & { lessonId: string; version: number })[]>(
      'GET',
      '/api/v1/progress',
    );
  }
  markStarted(versionId: string) {
    return this.authed<ProgressDto>('PUT', `/api/v1/progress/${enc(versionId)}`, {
      status: 'started',
    });
  }
  reviews(dueBefore?: Date) {
    const q = dueBefore ? `?dueBefore=${enc(dueBefore.toISOString())}` : '';
    return this.authed<ReviewItemDto[]>('GET', `/api/v1/reviews${q}`);
  }
  me() {
    return this.authed<MeDto>('GET', '/api/v1/me');
  }

  // ── 관리자 ──
  readonly admin = {
    list: () => this.authed<AdminLessonRow[]>('GET', '/api/v1/admin/lessons'),
    create: (input: DraftInput) =>
      this.authed<AdminLessonDetail>('POST', '/api/v1/admin/lessons', input),
    get: (id: string) => this.authed<AdminLessonDetail>('GET', `/api/v1/admin/lessons/${enc(id)}`),
    saveDraft: (id: string, expectedRevision: number, draft: LessonDraft) =>
      this.authed<AdminLessonDetail>('PUT', `/api/v1/admin/lessons/${enc(id)}/draft`, {
        expectedRevision,
        draft,
      }),
    generate: (id: string, expectedRevision: number, input: DraftInput) =>
      this.authed<AdminLessonDetail>('POST', `/api/v1/admin/lessons/${enc(id)}/generate`, {
        expectedRevision,
        input,
      }),
    review: (id: string, revision: number, checks: ReviewChecks) =>
      this.authed<AdminLessonDetail>('POST', `/api/v1/admin/lessons/${enc(id)}/review`, {
        revision,
        checks,
      }),
    publish: (id: string, expectedRevision: number) =>
      this.authed<PublishResult>('POST', `/api/v1/admin/lessons/${enc(id)}/publish`, {
        expectedRevision,
      }),
    versions: (id: string) =>
      this.authed<VersionHistoryItem[]>('GET', `/api/v1/admin/lessons/${enc(id)}/versions`),
  };
}
