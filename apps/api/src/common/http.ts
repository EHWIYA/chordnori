/** Express 타입 패키지 없이 쓰는 최소 요청·응답 모양. */
export interface AuthUser {
  id: string;
  role: 'learner' | 'admin';
}

export interface HttpRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
  body?: unknown;
  user?: AuthUser;
  requestId?: string;
}

export interface HttpResponse {
  statusCode: number;
  setHeader(name: string, value: string | string[]): void;
  getHeader(name: string): unknown;
  status(code: number): HttpResponse;
  json(body: unknown): void;
}

export const header = (req: HttpRequest, name: string): string | undefined => {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

/** Set-Cookie를 덮어쓰지 않고 더한다. */
export function appendSetCookie(res: HttpResponse, cookie: string): void {
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev.map(String) : prev ? [String(prev)] : [];
  res.setHeader('Set-Cookie', [...list, cookie]);
}

export function parseCookies(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const piece of (raw ?? '').split(';')) {
    const part = piece.trim();
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

/**
 * 요청자 IP. 앞단 프록시를 믿는 환경(Vercel)에서만 x-forwarded-for 첫 값을 쓴다.
 * 그 밖에서는 위조할 수 있는 헤더라 소켓 주소를 쓴다.
 */
export function clientIp(req: HttpRequest, trustProxy: boolean): string {
  if (trustProxy) {
    const real = header(req, 'x-real-ip');
    if (real) return real.trim();
    const xff = header(req, 'x-forwarded-for');
    if (xff) return xff.split(',')[0]!.trim();
  }
  return req.socket?.remoteAddress ?? req.ip ?? 'unknown';
}
