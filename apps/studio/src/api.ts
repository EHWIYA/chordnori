import { ApiClient } from '@chordnori/api-client';
import type { Session } from '@chordnori/api-client';
import { create } from 'zustand';

export const useAuth = create<{ session: Session | null; ready: boolean }>(() => ({
  session: null,
  ready: false,
}));

/** 같은 출처 `/api` (Vercel rewrite·vite proxy). 관리자 권한은 서버가 DB로 다시 확인한다. */
export const api = new ApiClient({
  onSession: (session) => useAuth.setState({ session }),
  hasSession: () => document.cookie.split('; ').includes('cn_session=1'),
});

export async function bootAuth() {
  try {
    await api.restore();
  } catch {
    // 서버에 닿지 않으면 로그인 화면에서 다시 시도한다
  } finally {
    useAuth.setState({ ready: true });
  }
}
