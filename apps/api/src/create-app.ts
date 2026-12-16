import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ErrorFilter } from './common/error.filter.js';
import type { HttpRequest, HttpResponse } from './common/http.js';
import { APP_CONFIG } from './config.js';
import type { AppConfig } from './config.js';

export const API_PREFIX = 'api/v1';

/** 로그 단계: 테스트는 오류만. */
export const logLevels = (): LogLevel[] =>
  process.env.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'];

/** 앱 구성 (main·테스트 공용). 설정은 만들 때의 process.env를 읽는다. */
export function configureApp(app: INestApplication): INestApplication {
  const config = app.get<AppConfig>(APP_CONFIG);
  const http = app.getHttpAdapter().getInstance() as {
    disable(name: string): void;
    use(fn: (req: HttpRequest, res: HttpResponse, next: () => void) => void): void;
  };
  http.disable('x-powered-by');
  http.use((req, res, next) => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  });
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
  app.useGlobalFilters(new ErrorFilter());
  app.enableCors({
    origin: config.corsOrigins.length ? config.corsOrigins : false,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-chordnori-csrf', 'x-chordnori-client'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  SwaggerModule.setup('docs', app, () => openApiDocument(app));
  return app;
}

/** 테스트·도구용: 앱을 만들고 구성한다 (listen은 부르는 쪽이). */
export async function createApp(): Promise<INestApplication> {
  return configureApp(await NestFactory.create(AppModule, { logger: logLevels() }));
}

/** OpenAPI 문서 (계약 검사용). */
export function openApiDocument(app: INestApplication) {
  const doc = new DocumentBuilder()
    .setTitle('Chordnori API')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, doc);
}
