/**
 * 고정 창 요청 제한. 서버리스에서는 인스턴스마다 따로 세므로 상한은 인스턴스당이다
 * (공유 저장소가 필요하면 후속). 오래된 키는 창이 바뀔 때 지운다.
 */
export class FixedWindowLimiter {
  private window = 0;
  private counts = new Map<string, number>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** 허용하면 true. */
  hit(key: string, nowMs: number): boolean {
    const w = Math.floor(nowMs / this.windowMs);
    if (w !== this.window) {
      this.window = w;
      this.counts.clear();
    }
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return n <= this.limit;
  }

  /** 다음 창까지 남은 초 (Retry-After). */
  retryAfterSec(nowMs: number): number {
    return Math.max(1, Math.ceil(((this.window + 1) * this.windowMs - nowMs) / 1000));
  }
}
