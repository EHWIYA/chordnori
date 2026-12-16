import { ApiClient } from '@chordnori/api-client';
import type { Session } from '@chordnori/api-client';
import { create } from 'zustand';

interface AuthState {
  session: Session | null;
  /** 저장된 로그인(refresh 쿠키) 확인을 마쳤는지. */
  ready: boolean;
}

export const useAuth = create<AuthState>(() => ({ session: null, ready: false }));

/** 같은 출처 `/api` (Vercel rewrite·vite proxy가 API로 넘긴다). refresh는 HttpOnly 쿠키. */
export const api = new ApiClient({
  onSession: (session) => useAuth.setState({ session }),
  hasSession: () => document.cookie.split('; ').includes('cn_session=1'),
});

/** 앱 시작 때 한 번: 쿠키로 로그인 상태를 되살린다. 실패하면 게스트. */
export async function bootAuth(): Promise<void> {
  try {
    await api.restore();
  } catch {
    // 서버에 닿지 않으면 게스트로 시작한다 (콘텐츠 화면이 오류를 따로 보여 준다)
  } finally {
    useAuth.setState({ ready: true });
  }
}

/** 지금 학습 기록을 어디에 쓰는지: 'guest' 또는 사용자 ID. 쿼리 키에 넣어 계정별로 캐시를 나눈다. */
export const useLearner = () => useAuth((s) => s.session?.user.id ?? 'guest');
