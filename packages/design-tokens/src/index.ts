/** 색 토큰 — 프로토타입 Learn v0.4의 :root 변수와 같다. */
export const colors = {
  navy: '#191b2d',
  purple: '#7862d4',
  lavender: '#b7a7ff',
  mint: '#24967d',
  bg: '#f5f5f9',
  ink: '#25263b',
  muted: '#737588',
  line: '#e4e3ec',
  /** 정답·오답 표시 (프로토타입 최근 퀴즈 기록과 같음). */
  correct: '#197b65',
  wrong: '#a13b51',
} as const;

export const radius = { card: 19, button: 11 } as const;
/** 터치 영역 최소 크기(px, 명세 9장). */
export const MIN_TOUCH = 44;

export type ColorToken = keyof typeof colors;

/** CSS 변수 이름·값 (예: --navy: #191b2d). 웹 앱이 :root에 적용한다. */
export function cssVariables(): Record<`--${string}`, string> {
  const out: Record<`--${string}`, string> = {};
  for (const [k, v] of Object.entries(colors)) out[`--${k === 'lavender' ? 'lav' : k}`] = v;
  return out;
}
