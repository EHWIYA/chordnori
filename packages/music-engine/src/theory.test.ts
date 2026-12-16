import { describe, expect, it } from 'vitest';
import {
  DIATONIC_NUMERALS,
  DIATONIC_QUALITIES,
  INTERVAL_NAMES,
  SCALE_FORMULAS,
  diatonicChord,
  intervalName,
  keySignature,
  relativeMinor,
} from './theory.js';
import { ROOT_NAMES, mod12, pitchClassOf } from './pitch.js';
import { scale } from './circle.js';

describe('SCALE_FORMULAS', () => {
  it('메이저는 온온반온온온반, 자연단음계는 온반온온반온온', () => {
    const steps = (f: readonly number[]) => f.map((v, i) => (f[i + 1] ?? 12) - v);
    expect(steps(SCALE_FORMULAS.major)).toEqual([2, 2, 1, 2, 2, 2, 1]);
    expect(steps(SCALE_FORMULAS.minor)).toEqual([2, 1, 2, 2, 1, 2, 2]);
  });

  it('12조 모두 Tonal 음계의 피치 클래스와 같다', () => {
    for (const [root, name] of ROOT_NAMES.entries()) {
      for (const mode of ['major', 'minor'] as const) {
        const expected = scale(name, mode).map(pitchClassOf);
        expect(SCALE_FORMULAS[mode].map((i) => mod12(root + i))).toEqual(expected);
      }
    }
  });
});

describe('intervalName', () => {
  it('반음 수 1~12의 음정 이름', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(intervalName)).toEqual([
      '단2도',
      '장2도',
      '단3도',
      '장3도',
      '완전4도',
      '증4도',
      '완전5도',
      '단6도',
      '장6도',
      '단7도',
      '장7도',
      '완전8도',
    ]);
    expect(INTERVAL_NAMES[0]).toBe('완전1도');
  });

  it('범위 밖은 거부한다', () => {
    expect(() => intervalName(13)).toThrow(RangeError);
    expect(() => intervalName(-1)).toThrow(RangeError);
    expect(() => intervalName(1.5)).toThrow(RangeError);
  });
});

describe('keySignature', () => {
  it('5도권 순서로 샵·플랫 개수와 순서를 낸다', () => {
    expect(keySignature(0)).toEqual({ kind: 'none', count: 0, accidentals: [] });
    expect(keySignature(7)).toEqual({ kind: 'sharp', count: 1, accidentals: ['F♯'] });
    expect(keySignature(2)).toEqual({ kind: 'sharp', count: 2, accidentals: ['F♯', 'C♯'] });
    expect(keySignature(5)).toEqual({ kind: 'flat', count: 1, accidentals: ['B♭'] });
    expect(keySignature(3)).toEqual({ kind: 'flat', count: 3, accidentals: ['B♭', 'E♭', 'A♭'] });
  });

  it('12조 모두: 조표 음이 그 메이저 음계에 들어 있고, 개수는 0~6', () => {
    for (let pc = 0; pc < 12; pc++) {
      const sig = keySignature(pc);
      expect(sig.count).toBeLessThanOrEqual(6);
      const pcs = SCALE_FORMULAS.major.map((i) => mod12(pc + i));
      for (const a of sig.accidentals) expect(pcs).toContain(pitchClassOf(a));
    }
  });
});

describe('relativeMinor', () => {
  it('나란한조: 메이저 으뜸음에서 단3도 아래 (C → A, G → E)', () => {
    expect(relativeMinor(0)).toBe(9);
    expect(relativeMinor(7)).toBe(4);
    expect(relativeMinor(5)).toBe(2);
  });

  it('나란한조 자연단음계는 같은 음을 쓴다', () => {
    for (let pc = 0; pc < 12; pc++) {
      const major = new Set(SCALE_FORMULAS.major.map((i) => mod12(pc + i)));
      const minor = new Set(SCALE_FORMULAS.minor.map((i) => mod12(relativeMinor(pc) + i)));
      expect(minor).toEqual(major);
    }
  });
});

describe('diatonicChord', () => {
  it('메이저 다이어토닉 3화음: I ii iii IV V vi vii°', () => {
    expect(DIATONIC_NUMERALS).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(DIATONIC_QUALITIES).toEqual([
      'Major',
      'Minor',
      'Minor',
      'Major',
      'Major',
      'Minor',
      'dim',
    ]);
    expect(diatonicChord(0, 2)).toEqual({ degree: 2, numeral: 'ii', root: 2, quality: 'Minor' });
    expect(diatonicChord(0, 5)).toEqual({ degree: 5, numeral: 'V', root: 7, quality: 'Major' });
    expect(diatonicChord(7, 7)).toEqual({ degree: 7, numeral: 'vii°', root: 6, quality: 'dim' });
  });

  it('12조 모두: 구성음이 그 음계 밖으로 나가지 않는다', () => {
    const formulas: Record<string, number[]> = {
      Major: [0, 4, 7],
      Minor: [0, 3, 7],
      dim: [0, 3, 6],
    };
    for (let key = 0; key < 12; key++) {
      const pcs = new Set(SCALE_FORMULAS.major.map((i) => mod12(key + i)));
      for (let d = 1; d <= 7; d++) {
        const c = diatonicChord(key, d);
        for (const i of formulas[c.quality]!) expect(pcs.has(mod12(c.root + i))).toBe(true);
      }
    }
  });

  it('도수는 1~7만 받는다', () => {
    expect(() => diatonicChord(0, 0)).toThrow(RangeError);
    expect(() => diatonicChord(0, 8)).toThrow(RangeError);
  });
});
