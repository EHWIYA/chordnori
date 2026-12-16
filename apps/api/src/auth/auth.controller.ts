import { Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG } from '../config.js';
import type { AppConfig } from '../config.js';
import { forbidden } from '../common/errors.js';
import { appendSetCookie, header, parseCookies } from '../common/http.js';
import type { HttpRequest, HttpResponse } from '../common/http.js';
import { LimitsService } from '../common/limits.service.js';
import { AuthService } from './auth.service.js';
import type { SessionTokens } from './auth.service.js';

export const REFRESH_COOKIE = 'cn_refresh';
/** 로그인 여부 표시 (비밀 아님). 웹이 게스트일 때 refresh 요청을 보내지 않게 한다. */
export const SESSION_FLAG_COOKIE = 'cn_session';
const COOKIE_PATH = '/api/v1/auth';

/**
 * 웹: refresh 토큰은 HttpOnly·SameSite=Strict 쿠키로만 주고 받는다. 쿠키를 쓰는 요청은
 * x-chordnori-csrf 헤더가 있어야 한다(교차 출처에서는 사전 요청에 막힌다).
 * 모바일: x-chordnori-client: mobile 이면 본문으로 주고 받는다 (SecureStore 보관).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(LimitsService) private readonly limits: LimitsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @HttpCode(201)
  @ApiOperation({ summary: '이메일·비밀번호로 가입하고 바로 로그인' })
  async register(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse) {
    this.limits.check('auth', req, res);
    return this.respond(req, res, await this.auth.register(req.body));
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: '로그인 → access/refresh' })
  async login(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse) {
    this.limits.check('auth', req, res);
    return this.respond(req, res, await this.auth.login(req.body));
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'refresh 회전 → 새 access/refresh' })
  async refresh(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse) {
    try {
      return this.respond(req, res, await this.auth.refresh(this.refreshToken(req)));
    } catch (e) {
      if (!this.isMobile(req)) this.clearCookies(res);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: '세션 폐기' })
  async logout(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse) {
    await this.auth.logout(this.refreshToken(req));
    if (!this.isMobile(req)) this.clearCookies(res);
  }

  private isMobile(req: HttpRequest) {
    return header(req, 'x-chordnori-client') === 'mobile';
  }

  private refreshToken(req: HttpRequest): string | undefined {
    if (this.isMobile(req)) {
      const t = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
      return typeof t === 'string' && t.length > 0 && t.length <= 200 ? t : undefined;
    }
    const token = parseCookies(header(req, 'cookie'))[REFRESH_COOKIE];
    if (token && header(req, 'x-chordnori-csrf') !== '1') {
      throw forbidden('요청 출처를 확인할 수 없습니다');
    }
    return token || undefined;
  }

  private cookie(value: string, maxAgeSec: number) {
    return [
      `${REFRESH_COOKIE}=${encodeURIComponent(value)}`,
      `Path=${COOKIE_PATH}`,
      `Max-Age=${maxAgeSec}`,
      'HttpOnly',
      'SameSite=Strict',
      ...(this.config.cookieSecure ? ['Secure'] : []),
    ].join('; ');
  }

  private flagCookie(on: boolean, maxAgeSec: number) {
    return [
      `${SESSION_FLAG_COOKIE}=${on ? '1' : ''}`,
      'Path=/',
      `Max-Age=${on ? maxAgeSec : 0}`,
      'SameSite=Strict',
      ...(this.config.cookieSecure ? ['Secure'] : []),
    ].join('; ');
  }

  private clearCookies(res: HttpResponse) {
    appendSetCookie(res, this.cookie('', 0));
    appendSetCookie(res, this.flagCookie(false, 0));
  }

  private respond(req: HttpRequest, res: HttpResponse, s: SessionTokens) {
    const body = { user: s.user, accessToken: s.accessToken, accessExpiresAt: s.accessExpiresAt };
    if (this.isMobile(req)) {
      return { ...body, refreshToken: s.refreshToken, refreshExpiresAt: s.refreshExpiresAt };
    }
    const maxAge = Math.floor((Date.parse(s.refreshExpiresAt) - Date.now()) / 1000);
    appendSetCookie(res, this.cookie(s.refreshToken, maxAge));
    appendSetCookie(res, this.flagCookie(true, maxAge));
    res.setHeader('Cache-Control', 'no-store');
    return body;
  }
}
