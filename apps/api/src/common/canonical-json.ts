import { createHash } from 'node:crypto';

/** 키를 정렬한 JSON. 같은 값이면 항상 같은 문자열이다 (배포본 checksum 기준). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v as object)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
