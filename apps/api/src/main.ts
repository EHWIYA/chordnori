import { createApp } from './app.js';

async function bootstrap() {
  const app = await createApp();
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  // HOST가 없으면 모든 주소에서 받는다 (Vercel·컨테이너). 로컬 확인은 127.0.0.1
  await (process.env.HOST ? app.listen(port, process.env.HOST) : app.listen(port));
}

void bootstrap();
