import argon2 from 'argon2';

/**
 * Argon2id. 비용은 OWASP 권장 최소값(m=19MiB, t=2, p=1)에서 시작하고,
 * 실제 환경 측정값은 docs/qa/4단계 문서에 기록한다 (명세 7장: 환경 벤치마크로 결정).
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

/** 해시 형식이 잘못돼도 예외 대신 false. */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}
