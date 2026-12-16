import { randomBytes } from 'node:crypto';

export interface AppConfig {
  jwtSecret: string;
  /** access JWT 수명(초) */
  accessTtlSec: number;
  /** refresh 토큰 수명(일) */
  refreshTtlDays: number;
  /** refresh 쿠키에 Secure를 붙인다 (운영 true, 로컬 http 확인 때만 false) */
  cookieSecure: boolean;
  corsOrigins: string[];
  /** Vercel처럼 앞단이 x-forwarded-for를 덮어쓰는 환경에서만 true */
  trustProxy: boolean;
  /** 로그인·가입 요청 상한 (IP당 1분) */
  authRateLimit: number;
  /** 게스트 채점 요청 상한 (IP당 1분) */
  gradeRateLimit: number;
}

const isProduction = (env: NodeJS.ProcessEnv) =>
  env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';

const positiveInt = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  let jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    if (isProduction(env)) throw new Error('JWT_SECRET(32자 이상)이 필요합니다');
    // 로컬 개발: 프로세스마다 새 비밀값 (재시작하면 다시 로그인)
    jwtSecret = randomBytes(32).toString('hex');
  }
  return {
    jwtSecret,
    accessTtlSec: positiveInt(env.ACCESS_TTL_SEC, 15 * 60),
    refreshTtlDays: positiveInt(env.REFRESH_TTL_DAYS, 30),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE !== 'false' : isProduction(env),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    trustProxy: env.VERCEL === '1' || env.TRUST_PROXY === '1',
    authRateLimit: positiveInt(env.AUTH_RATE_LIMIT, 10),
    gradeRateLimit: positiveInt(env.GRADE_RATE_LIMIT, 120),
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
