/**
 * 직렬화 트랜잭션을 충돌(P2034)이나 동시 고유키 충돌(P2002) 때 다시 시도한다.
 * 다시 시도하면 앞선 요청이 남긴 행을 읽고 같은 결과를 돌려준다(멱등).
 */
export async function withRetry<T>(run: () => Promise<T>, attempts = 6): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (e) {
      const code = (e as { code?: string }).code;
      const retryable =
        code === 'P2034' || code === 'P2002' || /40001|40P01/u.test(String((e as Error).message));
      if (!retryable || i >= attempts) throw e;
      // 지수 백오프 + 흔들기: 20, 40, 80, 160, 320ms 근처
      await new Promise((r) => setTimeout(r, 10 * 2 ** i + Math.floor(Math.random() * 20)));
    }
  }
}
