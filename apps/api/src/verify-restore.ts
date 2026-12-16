import { verifyRestore } from './ops/verify-restore.js';
import { PrismaService } from './prisma.service.js';

/**
 * 복구한 DB 점검 (infra/backup/restore-drill.sh가 부른다).
 * 사용: DATABASE_URL=<복구한 임시 DB> node dist/verify-restore.js
 * 표별 행 수와 문제 목록을 JSON으로 출력하고, 문제가 있으면 종료 코드 1.
 */
const prisma = new PrismaService();
try {
  const report = await verifyRestore(prisma);
  console.log(JSON.stringify(report, null, 2));
  if (report.problems.length) process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
