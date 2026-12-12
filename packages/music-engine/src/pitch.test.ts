import { describe, expect, it } from 'vitest';
import { FIFTH_NAMES, ROOT_NAMES, parseNoteName, pitchClassOf } from './index.js';

describe('음이름과 피치 클래스', () => {
  it('기본 근음 표기는 프로토타입(Studio v0.3)과 같다', () => {
    expect(ROOT_NAMES).toEqual(['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
  });

  it('5도권 표기는 C부터 상행 순서다', () => {
    expect(FIFTH_NAMES).toEqual(['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F']);
  });

  it('기본 근음 표기의 피치 클래스는 0~11 순서다', () => {
    expect(ROOT_NAMES.map(pitchClassOf)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('이명동음은 같은 피치 클래스다', () => {
    expect(pitchClassOf('C♯')).toBe(pitchClassOf('D♭'));
    expect(pitchClassOf('F♯')).toBe(pitchClassOf('G♭'));
  });

  it('옥타브 경계를 넘는 표기를 0~11로 접는다', () => {
    expect(pitchClassOf('B♯')).toBe(0);
    expect(pitchClassOf('C♭')).toBe(11);
    expect(pitchClassOf('E♯')).toBe(5);
    expect(pitchClassOf('G♯♯')).toBe(9);
    expect(pitchClassOf('B♭♭')).toBe(9);
  });

  it('ASCII 표기(#, b)도 받는다', () => {
    expect(pitchClassOf('C#')).toBe(1);
    expect(pitchClassOf('Bb')).toBe(10);
    expect(parseNoteName('F##')).toEqual({ letter: 'F', accidental: 2 });
  });

  it('올림과 내림이 섞이거나 글자가 잘못된 표기는 거부한다', () => {
    for (const bad of ['', 'H', 'c', 'C♯♭', 'Cb#', 'C ', '♯C', 'C4']) {
      expect(() => parseNoteName(bad), bad).toThrow(RangeError);
    }
  });
});
