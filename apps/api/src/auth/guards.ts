import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { forbidden, unauthorized } from '../common/errors.js';
import { header } from '../common/http.js';
import type { HttpRequest } from '../common/http.js';
import { PrismaService } from '../prisma.service.js';
import { AuthService } from './auth.service.js';

function bearer(req: HttpRequest): string | null {
  const h = header(req, 'authorization');
  const m = h?.match(/^Bearer ([A-Za-z0-9._-]+)$/u);
  return m ? m[1]! : null;
}

/** access JWT가 있어야 한다. req.user를 채운다. */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<HttpRequest>();
    const token = bearer(req);
    const user = token ? this.auth.access.verify(token) : null;
    if (!user) throw unauthorized();
    req.user = user;
    return true;
  }
}

/** 관리자: 토큰의 역할을 믿지 않고 DB에서 다시 확인한다 (명세 7장 관리자 서버 권한 검사). */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<HttpRequest>();
    const token = bearer(req);
    const claims = token ? this.auth.access.verify(token) : null;
    if (!claims) throw unauthorized();
    const user = await this.prisma.user.findUnique({
      where: { id: claims.id },
      select: { id: true, role: true },
    });
    if (!user) throw unauthorized();
    if (user.role !== 'admin') throw forbidden('관리자만 사용할 수 있습니다');
    req.user = user;
    return true;
  }
}
