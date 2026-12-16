import { describe, expect, it } from 'vitest';
import { MIN_TOUCH, colors, contrastRatio, cssVariables } from './index.js';

describe('design-tokens', () => {
  it('프로토타입 :root 변수 이름으로 CSS 변수를 만든다', () => {
    const v = cssVariables();
    expect(v['--navy']).toBe(colors.navy);
    expect(v['--lav']).toBe('#b7a7ff');
    expect(Object.keys(v)).toHaveLength(Object.keys(colors).length);
  });

  it('모든 색은 6자리 hex다', () => {
    for (const c of Object.values(colors)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('터치 영역 최소값은 44px', () => {
    expect(MIN_TOUCH).toBe(44);
  });

  it('글자색 대비는 WCAG AA 4.5:1 이상 (본문·보조 문구·강조 글자)', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    for (const fg of [colors.ink, colors.muted, colors.purpleText, colors.correct, colors.wrong]) {
      for (const bg of [colors.bg, '#ffffff']) {
        expect(contrastRatio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // 보라 단추의 흰 글자
    expect(contrastRatio('#ffffff', colors.purple)).toBeGreaterThanOrEqual(4.5);
  });
});
