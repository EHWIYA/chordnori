import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { APP_CONFIG } from '../config.js';
import type { AppConfig } from '../config.js';
import { conflict, unauthorized } from '../common/errors.js';
import type { AuthUser } from '../common/http.js';
import { parseInput } from '../common/validation.js';
import { hashPassword, verifyPassword } from '../password.js';
import { PrismaService } from '../prisma.service.js';
import { AccessTokens, hashRefreshToken, newRefreshToken } from './tokens.js';

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('이메일 형식이 아닙니다')),
  password: z.string().min(8, '비밀번호는 8자 이상입니다').max(128, '비밀번호는 128자 이하입니다'),
});

export interface SessionTokens {
  user: { id: string; email: string; role: AuthUser['role'] };
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

const DAY_MS = 86_400_000;

@Injectable()
export class AuthService {
  readonly access: AccessTokens;
  private dummyHash: Promise<string> | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.access = new AccessTokens(config.jwtSecret, config.accessTtlSec);
  }

  async register(body: unknown, now = new Date()): Promise<SessionTokens> {
    const { email, password } = parseInput(credentialsSchema, body);
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.prisma.user.create({ data: { email, passwordHash } });
      await this.prisma.auditEvent.create({ data: { actorId: user.id, action: 'auth.register' } });
      return this.startSession(user, now);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        throw conflict('EMAIL_TAKEN', '이미 가입된 이메일입니다');
      }
      throw e;
    }
  }

  async login(body: unknown, now = new Date()): Promise<SessionTokens> {
    const { email, password } = parseInput(credentialsSchema, body);
    const user = await this.prisma.user.findUnique({ where: { email } });
    // 없는 계정도 같은 시간이 걸리게 가짜 해시로 검증한다
    this.dummyHash ??= hashPassword('chordnori-timing-equalizer');
    const ok = await verifyPassword(user?.passwordHash ?? (await this.dummyHash), password);
    if (!user || !ok) throw unauthorized('이메일 또는 비밀번호가 올바르지 않습니다');
    return this.startSession(user, now);
  }

  /** refresh 회전: 쓰인 토큰은 폐기하고 새 토큰을 준다. 폐기된 토큰이 다시 오면 그 사용자의 세션을 모두 끊는다. */
  async refresh(token: string | undefined, now = new Date()): Promise<SessionTokens> {
    if (!token) throw unauthorized('세션이 없습니다');
    const refreshHash = hashRefreshToken(token);
    const outcome = await this.prisma.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { refreshHash },
        include: { user: true },
      });
      if (!session) return { kind: 'missing' as const };
      if (session.revokedAt) {
        // 이미 회전된 토큰이 다시 왔다: 탈취로 보고 그 사용자의 세션을 모두 끊는다 (이 변경은 커밋한다)
        await tx.session.updateMany({
          where: { userId: session.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.auditEvent.create({
          data: { actorId: session.userId, action: 'auth.refresh_reuse', targetId: session.id },
        });
        return { kind: 'reused' as const };
      }
      if (session.expiresAt <= now) return { kind: 'expired' as const };
      // 동시에 두 번 회전하지 않도록 아직 살아 있는 행만 폐기한다
      const revoked = await tx.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count !== 1) return { kind: 'expired' as const };
      return { kind: 'ok' as const, tokens: await this.startSession(session.user, now, tx) };
    });
    if (outcome.kind === 'ok') return outcome.tokens;
    throw unauthorized(
      outcome.kind === 'missing' ? '세션이 없습니다' : '세션이 만료되었습니다. 다시 로그인하세요',
    );
  }

  async logout(token: string | undefined, now = new Date()): Promise<void> {
    if (!token) return;
    await this.prisma.session.updateMany({
      where: { refreshHash: hashRefreshToken(token), revokedAt: null },
      data: { revokedAt: now },
    });
  }

  private async startSession(
    user: { id: string; email: string; role: AuthUser['role'] },
    now: Date,
    tx: Pick<PrismaService, 'session'> = this.prisma,
  ): Promise<SessionTokens> {
    const refreshToken = newRefreshToken();
    const refreshExpires = new Date(now.getTime() + this.config.refreshTtlDays * DAY_MS);
    await tx.session.create({
      data: {
        userId: user.id,
        refreshHash: hashRefreshToken(refreshToken),
        expiresAt: refreshExpires,
      },
    });
    const access = this.access.sign({ id: user.id, role: user.role }, now);
    return {
      user: { id: user.id, email: user.email, role: user.role },
      accessToken: access.token,
      accessExpiresAt: access.expiresAt,
      refreshToken,
      refreshExpiresAt: refreshExpires.toISOString(),
    };
  }
}
