import { pianoKeys } from '@chordnori/visual-engine';
import type { PianoKey } from '@chordnori/visual-engine';

/** 터치 영역 최소 크기(px, 명세 9장). */
export const MIN_TOUCH = 44;

export interface KeyRect extends PianoKey {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 24건반을 픽셀 사각형으로. 흰건반 폭은 화면 폭에 맞추되, 누를 수 있는 건반은
 * 최소 44px로 두고 넘치면 가로로 스크롤한다 (웹 390px 화면의 23px 문제 해결).
 */
export function keyboardLayout(
  start: number,
  availableWidth: number,
  height: number,
  interactive: boolean,
) {
  const keys = pianoKeys(start);
  const whiteCount = keys.filter((k) => !k.black).length;
  const fit = availableWidth / whiteCount;
  const whiteW = interactive ? Math.max(MIN_TOUCH, fit) : fit;
  const width = whiteW * whiteCount;
  const rects: KeyRect[] = keys.map((k) => ({
    ...k,
    x: (k.left / 100) * width,
    y: 0,
    w: (k.width / 100) * width,
    h: k.black ? height * 0.62 : height,
  }));
  return { rects, width, height, scrolls: width > availableWidth + 0.5 };
}
