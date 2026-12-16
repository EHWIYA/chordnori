import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importLessons } from './content/importer.js';
import { PrismaService } from './prisma.service.js';

/**
 * 강의 JSON 폴더를 DB에 반영한다 (멱등).
 * 사용: node dist/seed.js [강의 폴더] [순서 파일(JSON 배열, 각 항목에 id)]
 * 기본값은 저장소의 출시 커리큘럼(contents/published, 순서는 contents/curriculum.json)이다.
 */
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const dir = resolve(process.argv[2] ?? join(repo, 'contents/published'));
const orderFile = process.argv[3] ?? join(repo, 'contents/curriculum.json');

const order = (JSON.parse(readFileSync(orderFile, 'utf8')) as { id: string }[]).map((x) => x.id);
const lessons = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id: string })
  .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
const missing = lessons.filter((l) => !order.includes(l.id)).map((l) => l.id);
if (missing.length) throw new Error(`순서 파일에 없는 강의: ${missing.join(', ')}`);

const prisma = new PrismaService();
try {
  const results = await importLessons(prisma, lessons);
  for (const r of results)
    console.log(`${r.action === 'published' ? '배포' : '같음'} ${r.id} v${r.version}`);
  console.log(
    `강의 ${results.length}개 반영 (새 버전 ${results.filter((r) => r.action === 'published').length}개)`,
  );
} finally {
  await prisma.$disconnect();
}
