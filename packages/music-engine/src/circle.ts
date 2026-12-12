import { Scale } from 'tonal';
import { assertPitchClass, fromAsciiName, mod12, parseNoteName, toAsciiName } from './pitch.js';
import type { NoteName, PitchClass } from './pitch.js';

export type CircleDirection = 1 | -1;

/** 5도권 이동: 상행(+1)은 +7반음, 하행(-1)은 -7반음 (mod 12). */
export function circleNext(pc: PitchClass, direction: CircleDirection): PitchClass {
  assertPitchClass(pc);
  if (direction !== 1 && direction !== -1) {
    throw new RangeError(`방향은 1(상행) 또는 -1(하행)이어야 합니다: ${direction}`);
  }
  return mod12(pc + 7 * direction);
}

export type ScaleMode = 'major' | 'minor';

/** 조성 음계 (minor는 자연단음계). 철자는 Tonal을 따른다. */
export function scale(key: NoteName, mode: ScaleMode): NoteName[] {
  parseNoteName(key);
  if (mode !== 'major' && mode !== 'minor') {
    throw new RangeError(`지원하지 않는 선법입니다: ${mode}`);
  }
  return Scale.get(`${toAsciiName(key)} ${mode}`).notes.map(fromAsciiName);
}
