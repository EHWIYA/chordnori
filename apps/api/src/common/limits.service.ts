import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG } from '../config.js';
import type { AppConfig } from '../config.js';
import { ApiError } from './errors.js';
import { clientIp } from './http.js';
import type { HttpRequest, HttpResponse } from './http.js';
import { FixedWindowLimiter } from './rate-limit.js';

const MINUTE = 60_000;

/** 경로 묶음별 IP 요청 제한. 넘으면 429 + Retry-After. */
@Injectable()
export class LimitsService {
  private readonly limiters: Record<'auth' | 'grade', FixedWindowLimiter>;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.limiters = {
      auth: new FixedWindowLimiter(config.authRateLimit, MINUTE),
      grade: new FixedWindowLimiter(config.gradeRateLimit, MINUTE),
    };
  }

  check(kind: 'auth' | 'grade', req: HttpRequest, res: HttpResponse, nowMs = Date.now()): void {
    const limiter = this.limiters[kind];
    if (limiter.hit(clientIp(req, this.config.trustProxy), nowMs)) return;
    res.setHeader('Retry-After', String(limiter.retryAfterSec(nowMs)));
    throw new ApiError(429, 'RATE_LIMITED', '요청이 너무 많습니다. 잠시 후 다시 시도하세요');
  }
}
