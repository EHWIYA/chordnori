import { describe, expect, it } from 'vitest';
import { FIFTH_NAMES, circleNext, pitchClassOf, scale } from './index.js';

const roots = Array.from({ length: 12 }, (_, pc) => pc);

describe('circleNext(pc, direction)', () => {
  it('C에서 상행으로 12번 가면 5도권 순서를 모두 지나 C로 돌아온다', () => {
    const visited: number[] = [];
    let pc = 0;
    for (let i = 0; i < 12; i++) {
      visited.push(pc);
      pc = circleNext(pc, 1);
    }
    expect(visited).toEqual(FIFTH_NAMES.map(pitchClassOf));
    expect(pc).toBe(0);
  });

  it('C에서 하행으로 12번 가면 5도권 역순을 지난다', () => {
    const visited: number[] = [];
    let pc = 0;
    for (let i = 0; i < 12; i++) {
      pc = circleNext(pc, -1);
      visited.push(pc);
    }
    expect(visited).toEqual([...FIFTH_NAMES].reverse().map(pitchClassOf));
  });

  it('12조성 × 상·하행 24가지: 상행은 +7, 하행은 -7 반음이고 서로 되돌린다', () => {
    const expectedUp = [7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6];
    const expectedDown = [5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4];
    for (const pc of roots) {
      expect(circleNext(pc, 1), `up ${pc}`).toBe(expectedUp[pc]);
      expect(circleNext(pc, -1), `down ${pc}`).toBe(expectedDown[pc]);
      expect(circleNext(circleNext(pc, 1), -1)).toBe(pc);
    }
  });

  it('잘못된 입력은 거부한다', () => {
    expect(() => circleNext(12, 1)).toThrow(RangeError);
    expect(() => circleNext(0, 0 as 1)).toThrow(RangeError);
  });
});

describe('scale(key, mode)', () => {
  it('장조·단조 음계를 조성에 맞는 철자로 낸다', () => {
    expect(scale('C', 'major')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
    expect(scale('A', 'minor')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(scale('F♯', 'major')).toEqual(['F♯', 'G♯', 'A♯', 'B', 'C♯', 'D♯', 'E♯']);
    expect(scale('E♭', 'major')).toEqual(['E♭', 'F', 'G', 'A♭', 'B♭', 'C', 'D']);
    expect(scale('C', 'minor')).toEqual(['C', 'D', 'E♭', 'F', 'G', 'A♭', 'B♭']);
  });

  it('잘못된 조성 이름은 거부한다', () => {
    expect(() => scale('H', 'major')).toThrow(RangeError);
  });
});
