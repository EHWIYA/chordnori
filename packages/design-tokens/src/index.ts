/** 색 토큰 — 프로토타입 Learn v0.4의 :root 변수와 같다. */
export const colors = {
  navy: '#191b2d',
  purple: '#7862d4',
  /** 작은 보라 글자(eyebrow·링크)용. --purple은 배경 대비가 4.3:1이라 글자에는 이것을 쓴다. */
  purpleText: '#6650c0',
  lavender: '#b7a7ff',
  mint: '#24967d',
  bg: '#f5f5f9',
  ink: '#25263b',
  /** 보조 문구. 프로토타입 #737588은 배경 위 4.17:1이라 AA 4.5:1을 맞추려 어둡게 바꿨다 (6단계 접근성 QA). */
  muted: '#686a7d',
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
  for (const [k, v] of Object.entries(colors)) {
    const name = k === 'lavender' ? 'lav' : k.replace(/[A-Z]/gu, (m) => `-${m.toLowerCase()}`);
    out[`--${name}`] = v;
  }
  return out;
}

/** WCAG 2 대비율 (예: #000000 / #ffffff → 21). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(bl!);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
