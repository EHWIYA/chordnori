// 측정·스크린샷 도구가 같이 쓰는 로컬 서버 띄우기 (e2e와 같은 구성: API 4310 · 웹 4173 · Studio 4174).
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const shell = process.platform === 'win32';
export const DB =
  process.env.E2E_DATABASE_URL ??
  'postgresql://chordnori:chordnori-local@127.0.0.1:55432/chordnori_e2e';
export const API = 'http://127.0.0.1:4310';
export const WEB = 'http://127.0.0.1:4173';
export const STUDIO = 'http://127.0.0.1:4174';
/** 가짜 관리자 (공개 저장소용 값). */
export const ADMIN = { email: 'admin@example.test', password: 'local-admin-pass-1' };

const TRUNCATE =
  'TRUNCATE users, sessions, chapters, concepts, lessons, lesson_drafts, content_reviews, lesson_versions, questions, attempts, lesson_progress, review_items, audit_events CASCADE;';

async function waitFor(url) {
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // 아직 뜨지 않음
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${url}이 뜨지 않습니다`);
}

/**
 * DB를 비우고 30강·가짜 관리자를 넣은 뒤 서버를 띄운다. 돌려받은 stop()으로 끈다.
 * 빌드 결과(apps/api/dist, apps/web/dist, apps/studio/dist)와 pnpm db:up이 필요하다.
 */
export async function startServers({ studio = false } = {}) {
  const env = { ...process.env, DATABASE_URL: DB, DATABASE_URL_UNPOOLED: DB };
  const run = (cmd, argv, input, extra = {}) =>
    execFileSync(cmd, argv, {
      cwd: ROOT,
      env: { ...env, ...extra },
      shell,
      input,
      stdio: input ? ['pipe', 'pipe', 'inherit'] : 'pipe',
    });
  run('pnpm', ['--filter', '@chordnori/api', 'exec', 'prisma', 'migrate', 'deploy']);
  run(
    'pnpm',
    ['--filter', '@chordnori/api', 'exec', 'prisma', 'db', 'execute', '--stdin'],
    TRUNCATE,
  );
  run('node', ['apps/api/dist/seed.js']);
  run('node', ['apps/api/dist/create-admin.js', ADMIN.email], undefined, {
    ADMIN_PASSWORD: ADMIN.password,
  });

  const procs = [];
  const start = (cmd, argv, extra) =>
    procs.push(
      spawn(cmd, argv, {
        cwd: ROOT,
        env: { ...env, ...extra },
        shell,
        stdio: 'ignore',
        detached: !shell,
      }),
    );
  start('node', ['apps/api/dist/main.js'], {
    PORT: '4310',
    HOST: '127.0.0.1',
    JWT_SECRET: 'local-only-secret-0123456789abcdef0123456789',
    COOKIE_SECURE: 'false',
    AUTH_RATE_LIMIT: '1000',
    GRADE_RATE_LIMIT: '100000',
    NODE_ENV: 'production',
  });
  const preview = (app, port) =>
    start(
      'pnpm',
      [
        '--filter',
        `@chordnori/${app}`,
        'exec',
        'vite',
        'preview',
        '--port',
        port,
        '--strictPort',
        '--host',
        '127.0.0.1',
      ],
      { API_PROXY: API },
    );
  preview('web', '4173');
  if (studio) preview('studio', '4174');
  await waitFor(`${API}/health`);
  await waitFor(WEB);
  if (studio) await waitFor(STUDIO);

  return () => {
    for (const p of procs) {
      if (shell) {
        try {
          execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' });
        } catch {
          // 이미 끝남
        }
      } else {
        try {
          process.kill(-p.pid, 'SIGTERM'); // 프로세스 묶음 전체 (pnpm → vite)
        } catch {
          // 이미 끝남
        }
      }
    }
  };
}
