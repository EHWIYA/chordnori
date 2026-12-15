import { Chord, Note } from 'tonal';
import { describe, expect, it } from 'vitest';
import { CHORD_FORMULAS, CHORD_QUALITIES, ROOT_NAMES, chord, spellChord } from './index.js';
import type { ChordQuality } from './index.js';

/** Tonal 코드 기호 (독립 검증용). */
const TONAL_SYMBOL: Record<ChordQuality, string> = {
  Major: 'M',
  Minor: 'm',
  dim: 'dim',
  aug: 'aug',
  Maj7: 'maj7',
  m7: 'm7',
  '7': '7',
  'm7♭5': 'm7b5',
};

/** 전수 검사는 부하가 큰 CI·NAS에서 기본 5초를 넘을 수 있다 (단독 실행 1초 미만). */
const EXHAUSTIVE_TIMEOUT = 30_000;
const toAscii = (name: string) => name.replaceAll('♯', '#').replaceAll('♭', 'b');
const mod12 = (n: number) => ((n % 12) + 12) % 12;
const roots = Array.from({ length: 12 }, (_, pc) => pc);

describe('코드 공식', () => {
  it('8종 코드의 반음 공식은 명세 5장과 같다', () => {
    expect(CHORD_QUALITIES).toEqual(['Major', 'Minor', 'dim', 'aug', 'Maj7', 'm7', '7', 'm7♭5']);
    expect(CHORD_FORMULAS).toEqual({
      Major: [0, 4, 7],
      Minor: [0, 3, 7],
      dim: [0, 3, 6],
      aug: [0, 4, 8],
      Maj7: [0, 4, 7, 11],
      m7: [0, 3, 7, 10],
      '7': [0, 4, 7, 10],
      'm7♭5': [0, 3, 6, 10],
    });
  });

  it('반음 공식이 Tonal의 코드 구성음과 일치한다 (독립 검증)', () => {
    for (const q of CHORD_QUALITIES) {
      const tonal = Chord.getChord(TONAL_SYMBOL[q], 'C').notes.map((n) => Note.chroma(n));
      expect(tonal, q).toEqual(CHORD_FORMULAS[q]);
    }
  });
});

describe('chord(root, quality, inversion)', () => {
  const combos = roots.flatMap((root) =>
    CHORD_QUALITIES.flatMap((quality) =>
      Array.from({ length: CHORD_FORMULAS[quality].length }, (_, inversion) => ({
        root,
        quality,
        inversion,
      })),
    ),
  );

  it('12근음 × (3화음 4종×3 + 4화음 4종×4) = 336 조합을 모두 다룬다', () => {
    expect(combos).toHaveLength(336);
  });

  it('모든 조합에서 구성음 집합·최저음·오름차순이 맞다', { timeout: EXHAUSTIVE_TIMEOUT }, () => {
    for (const { root, quality, inversion } of combos) {
      const label = `${ROOT_NAMES[root]} ${quality} inv${inversion}`;
      const v = chord(root, quality, inversion);
      const formula = CHORD_FORMULAS[quality];

      expect(v.midi, label).toHaveLength(formula.length);
      expect(new Set(v.midi.map(mod12)), label).toEqual(
        new Set(formula.map((i) => mod12(root + i))),
      );
      expect(v.bass, label).toBe(mod12(root + formula[inversion]!));
      expect(mod12(v.midi[0]!), label).toBe(v.bass);
      for (let i = 1; i < v.midi.length; i++) {
        expect(v.midi[i]!, label).toBeGreaterThan(v.midi[i - 1]!);
      }
      for (const m of v.midi) {
        expect(m >= 0 && m <= 127, label).toBe(true);
      }
    }
  });

  it('기본형은 프로토타입처럼 60+근음+공식이다 (옥타브를 접지 않음)', () => {
    expect(chord(0, 'Major').midi).toEqual([60, 64, 67]);
    expect(chord(11, 'Maj7').midi).toEqual([71, 75, 78, 82]);
  });

  it('전위는 최저음을 한 옥타브 올린다', () => {
    expect(chord(0, 'Major', 1).midi).toEqual([64, 67, 72]);
    expect(chord(0, 'Major', 2).midi).toEqual([67, 72, 76]);
    expect(chord(7, '7', 3).midi).toEqual([77, 79, 83, 86]);
  });

  it('지원하지 않는 전위·근음·코드 종류는 거부한다', () => {
    expect(() => chord(0, 'Major', 3)).toThrow(RangeError);
    expect(() => chord(0, 'Maj7', 4)).toThrow(RangeError);
    expect(() => chord(0, 'Major', -1)).toThrow(RangeError);
    expect(() => chord(0, 'Major', 0.5)).toThrow(RangeError);
    expect(() => chord(12, 'Major')).toThrow(RangeError);
    expect(() => chord(-1, 'Major')).toThrow(RangeError);
    expect(() => chord(0, 'sus4' as ChordQuality)).toThrow(RangeError);
  });
});

describe('spellChord(rootSpelling, quality)', () => {
  it('12근음 × 8종 철자가 Tonal과 일치한다 (독립 검증)', { timeout: EXHAUSTIVE_TIMEOUT }, () => {
    for (const name of ROOT_NAMES) {
      for (const q of CHORD_QUALITIES) {
        const expected = Chord.getChord(TONAL_SYMBOL[q], toAscii(name)).notes;
        expect(spellChord(name, q).map(toAscii), `${name} ${q}`).toEqual(expected);
      }
    }
  });

  it('이명동음 근음은 철자를 다르게 낸다', () => {
    expect(spellChord('C♯', 'Major')).toEqual(['C♯', 'E♯', 'G♯']);
    expect(spellChord('D♭', 'Major')).toEqual(['D♭', 'F', 'A♭']);
  });

  it('겹올림·겹내림을 정확히 쓴다', () => {
    expect(spellChord('C♯', 'aug')).toEqual(['C♯', 'E♯', 'G♯♯']);
    expect(spellChord('B♭', 'm7♭5')).toEqual(['B♭', 'D♭', 'F♭', 'A♭']);
    expect(spellChord('C', 'dim')).toEqual(['C', 'E♭', 'G♭']);
  });

  it('철자의 피치 클래스가 chord()와 같다', () => {
    for (const [pc, name] of ROOT_NAMES.entries()) {
      for (const q of CHORD_QUALITIES) {
        const spelled = new Set(spellChord(name, q).map((n) => Note.chroma(toAscii(n))));
        expect(spelled, `${name} ${q}`).toEqual(new Set(chord(pc, q).midi.map(mod12)));
      }
    }
  });
});
