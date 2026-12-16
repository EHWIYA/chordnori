import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256 } from './canonical-json.js';
import { ApiError } from './errors.js';
import { toBody } from './error.filter.js';
import { clientIp, parseCookies } from './http.js';
import { FixedWindowLimiter } from './rate-limit.js';

describe('canonicalJson', () => {
  it('키 순서와 관계없이 같은 문자열이다', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe(
      canonicalJson({ a: { c: null, d: [3, { y: 2, z: 1 }] }, b: 1 }),
    );
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it('배열 순서는 지킨다', () => {
    expect(canonicalJson([2, 1])).not.toBe(canonicalJson([1, 2]));
  });

  it('sha256은 64자리 hex', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('FixedWindowLimiter', () => {
  it('창마다 상한까지만 허용한다', () => {
    const l = new FixedWindowLimiter(2, 60_000);
    expect([l.hit('a', 0), l.hit('a', 1), l.hit('a', 2), l.hit('b', 3)]).toEqual([
      true,
      true,
      false,
      true,
    ]);
    expect(l.retryAfterSec(30_000)).toBe(30);
    expect(l.hit('a', 60_000)).toBe(true);
  });
});

describe('parseCookies / clientIp', () => {
  it('쿠키를 이름별로 나눈다', () => {
    expect(parseCookies('a=1; cn_refresh=x%2By; bad; =z')).toEqual({ a: '1', cn_refresh: 'x+y' });
    expect(parseCookies(undefined)).toEqual({});
  });

  it('프록시를 믿지 않으면 x-forwarded-for를 무시한다', () => {
    const req = {
      method: 'GET',
      url: '/',
      headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' },
      socket: { remoteAddress: '127.0.0.1' },
    };
    expect(clientIp(req, false)).toBe('127.0.0.1');
    expect(clientIp(req, true)).toBe('1.2.3.4');
  });
});

describe('오류 응답 형식', () => {
  it('ApiError는 코드·메시지·requestId·fieldErrors를 그대로 준다', () => {
    const e = new ApiError(400, 'VALIDATION_FAILED', '입력', [{ path: 'email', message: 'x' }]);
    expect(toBody(e, 'r1')).toEqual({
      status: 400,
      body: {
        code: 'VALIDATION_FAILED',
        message: '입력',
        requestId: 'r1',
        fieldErrors: [{ path: 'email', message: 'x' }],
      },
    });
  });

  it('알 수 없는 오류는 500으로 내용을 숨긴다', () => {
    expect(toBody(new Error('DATABASE_URL=postgres://secret'), 'r2')).toEqual({
      status: 500,
      body: { code: 'INTERNAL', message: '서버 오류가 발생했습니다', requestId: 'r2' },
    });
  });

  it('잘못된 JSON 본문(body-parser)은 400', () => {
    expect(
      toBody(Object.assign(new SyntaxError('Unexpected token'), { status: 400 }), 'r3').status,
    ).toBe(400);
  });
});
