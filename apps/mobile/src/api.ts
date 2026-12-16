import { ApiClient } from '@chordnori/api-client';
import type { Session, TokenStore } from '@chordnori/api-client';
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
import { create } from 'zustand';

/** API 주소. 빌드 때 EXPO_PUBLIC_API_URL로 바꿀 수 있다 (로컬 확인: http://<PC IP>:3000). */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://chordnori-api.vercel.app';

const KEY = 'chordnori.refresh';
/** refresh 토큰은 기기 보안 저장소(SecureStore)에만 둔다 (명세 7장). */
const secureTokens: TokenStore = {
  get: () => getItemAsync(KEY),
  set: async (t) => {
    if (t) await setItemAsync(KEY, t);
    else await deleteItemAsync(KEY);
  },
};

export const useAuth = create<{ session: Session | null; ready: boolean }>(() => ({
  session: null,
  ready: false,
}));

export const api = new ApiClient({
  baseUrl: API_URL,
  mode: 'mobile',
  tokenStore: secureTokens,
  onSession: (session) => useAuth.setState({ session }),
});

export async function bootAuth() {
  try {
    await api.restore();
  } catch {
    // 오프라인이면 게스트로 시작한다
  } finally {
    useAuth.setState({ ready: true });
  }
}

export const useLearner = () => useAuth((s) => s.session?.user.id ?? 'guest');
