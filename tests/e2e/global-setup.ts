import { execFileSync } from 'node:child_process';
import { E2E_ADMIN, E2E_DB } from '../../playwright.config.js';

/** e2e DB를 비우고 마이그레이션·샘플 강의·관리자(가짜 계정)를 넣는다. */
export default function globalSetup() {
  const env = { ...process.env, DATABASE_URL: E2E_DB, DATABASE_URL_UNPOOLED: E2E_DB };
  const shell = process.platform === 'win32';
  const run = (cmd: string, args: string[], input?: string, extra: Record<string, string> = {}) =>
    execFileSync(cmd, args, {
      env: { ...env, ...extra },
      input,
      stdio: input ? ['pipe', 'pipe', 'inherit'] : 'pipe',
      shell,
    });

  run('pnpm', ['--filter', '@chordnori/api', 'exec', 'prisma', 'migrate', 'deploy']);
  run(
    'pnpm',
    ['--filter', '@chordnori/api', 'exec', 'prisma', 'db', 'execute', '--stdin'],
    'TRUNCATE users, sessions, chapters, concepts, lessons, lesson_drafts, content_reviews, lesson_versions, questions, attempts, lesson_progress, review_items, audit_events CASCADE;',
  );
  run('node', ['apps/api/dist/seed.js']);
  run('node', ['apps/api/dist/create-admin.js', E2E_ADMIN.email], undefined, {
    ADMIN_PASSWORD: E2E_ADMIN.password,
  });
}
