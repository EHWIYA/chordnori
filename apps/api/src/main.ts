import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp, logLevels } from './create-app.js';

// Vercel NestJS 빌더는 후보 파일(src/main, src/app …) 중 '@nestjs/core'를 import하는 첫 파일을
// 함수 진입점으로 쓴다. 그래서 여기서 NestFactory를 직접 부르고 listen까지 한다 (vercel-entry.test.ts).
async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule, { logger: logLevels() }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  // HOST가 없으면 모든 주소에서 받는다 (Vercel·컨테이너). 로컬 확인은 127.0.0.1
  await (process.env.HOST ? app.listen(port, process.env.HOST) : app.listen(port));
}

void bootstrap();
