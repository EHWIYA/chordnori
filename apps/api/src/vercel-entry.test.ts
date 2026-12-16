import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vercel NestJS 빌더 규칙 (vercel/vercel packages/nestjs/src/build.ts, build-utils generate-node-builder-functions.ts):
// 아래 순서의 후보 중 '@nestjs/core'를 import하는 첫 파일이 함수 진입점이 된다.
const CANDIDATES = [
  'src/main',
  'src/app',
  'src/index',
  'src/server',
  'main',
  'app',
  'index',
  'server',
];
const EXTENSIONS = ['js', 'cjs', 'mjs', 'ts', 'cts', 'mts'];
const IMPORTS_NEST_CORE = /(?:from|require|import)\s*(?:\(\s*)?["']@nestjs\/core["']\s*(?:\))?/;
const root = join(import.meta.dirname, '..');

describe('Vercel 배포 규칙', () => {
  it('함수 진입점은 listen을 부르는 src/main.ts다', () => {
    const entry = CANDIDATES.flatMap((c) => EXTENSIONS.map((e) => `${c}.${e}`)).find(
      (f) =>
        existsSync(join(root, f)) && IMPORTS_NEST_CORE.test(readFileSync(join(root, f), 'utf8')),
    );
    expect(entry).toBe('src/main.ts');
    expect(readFileSync(join(root, entry!), 'utf8')).toContain('.listen(');
  });

  it('tsconfig에 module이 직접 있어 Vercel이 strict를 끄지 않는다', () => {
    // @vercel/node fixConfig: 이 파일 자체에 module이 없으면 extends를 풀기 전에 strict: false를 넣는다
    const tsconfig = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8')) as {
      compilerOptions: Record<string, unknown>;
    };
    expect(tsconfig.compilerOptions.module).toBeDefined();
    expect(tsconfig.compilerOptions.strict).not.toBe(false);
  });
});
