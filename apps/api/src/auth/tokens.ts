import { createHash, randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser } from '../common/http.js';

export interface AccessClaims {
  sub: string;
  role: AuthUser['role'];
}

/** 단기 access JWT (HS256). */
export class AccessTokens {
  private readonly jwt: JwtService;

  constructor(
    secret: string,
    private readonly ttlSec: number,
  ) {
    this.jwt = new JwtService({ secret, signOptions: { algorithm: 'HS256' } });
  }

  sign(user: AuthUser, now = new Date()): { token: string; expiresAt: string } {
    const iat = Math.floor(now.getTime() / 1000);
    const token = this.jwt.sign(
      { sub: user.id, role: user.role, iat },
      { expiresIn: this.ttlSec, audience: 'chordnori', issuer: 'chordnori-api' },
    );
    return { token, expiresAt: new Date((iat + this.ttlSec) * 1000).toISOString() };
  }

  /** 서명·만료·대상이 맞으면 사용자, 아니면 null. */
  verify(token: string): AuthUser | null {
    try {
      const c = this.jwt.verify<AccessClaims>(token, {
        algorithms: ['HS256'],
        audience: 'chordnori',
        issuer: 'chordnori-api',
      });
      if (typeof c.sub !== 'string' || (c.role !== 'learner' && c.role !== 'admin')) return null;
      return { id: c.sub, role: c.role };
    } catch {
      return null;
    }
  }
}

/** refresh 토큰 원문 (256비트). DB에는 해시만 둔다. */
export const newRefreshToken = () => randomBytes(32).toString('base64url');
export const hashRefreshToken = (token: string) =>
  createHash('sha256').update(token, 'utf8').digest('hex');
