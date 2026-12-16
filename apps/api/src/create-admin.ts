import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { credentialsSchema } from './auth/auth.service.js';
import { hashPassword } from './password.js';
import { PrismaService } from './prisma.service.js';

/**
 * 관리자 계정 만들기·지정. 비밀번호는 화면에 보이지 않게 입력받는다.
 * 사용: node dist/create-admin.js <이메일>
 * (자동화용으로만 ADMIN_PASSWORD 환경변수를 읽는다. 셸 기록에 남기지 않는다.)
 */
async function askHidden(prompt: string): Promise<string> {
  let muted = false;
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((done) => {
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      done(answer);
    });
    muted = true;
  });
}

const email = process.argv[2];
if (!email) {
  console.error('사용: node dist/create-admin.js <이메일>');
  process.exit(1);
}
const password = process.env.ADMIN_PASSWORD ?? (await askHidden('비밀번호(8자 이상): '));
const creds = credentialsSchema.safeParse({ email, password });
if (!creds.success) {
  console.error(creds.error.issues.map((i) => i.message).join(', '));
  process.exit(1);
}

const prisma = new PrismaService();
try {
  const passwordHash = await hashPassword(creds.data.password);
  const user = await prisma.user.upsert({
    where: { email: creds.data.email },
    update: { role: 'admin', passwordHash },
    create: { email: creds.data.email, passwordHash, role: 'admin' },
  });
  await prisma.session.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.auditEvent.create({ data: { actorId: user.id, action: 'admin.grant' } });
  console.log('관리자 계정을 준비했습니다.');
} finally {
  await prisma.$disconnect();
}
