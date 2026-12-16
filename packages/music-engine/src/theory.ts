import type { ChordQuality } from './chord.js';
import type { ScaleMode } from './circle.js';
import { FIFTH_NAMES, assertPitchClass, mod12, pitchClassOf } from './pitch.js';
import type { NoteName, PitchClass } from './pitch.js';

/** 음계 반음 공식 (minor는 자연단음계). */
export const SCALE_FORMULAS: Readonly<Record<ScaleMode, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

/** 반음 수(0~12)별 음정 이름. 6은 증4도로 부른다 (감5도와 같은 소리). */
export const INTERVAL_NAMES = [
  '완전1도',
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
] as const;

export function intervalName(semitones: number): string {
  if (!Number.isInteger(semitones) || semitones < 0 || semitones > 12) {
    throw new RangeError(`음정은 0~12반음이어야 합니다: ${semitones}`);
  }
  return INTERVAL_NAMES[semitones]!;
}

const SHARP_ORDER: readonly NoteName[] = ['F♯', 'C♯', 'G♯', 'D♯', 'A♯', 'E♯'];
const FLAT_ORDER: readonly NoteName[] = ['B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭'];

export interface KeySignature {
  kind: 'none' | 'sharp' | 'flat';
  count: number;
  /** 조표에 붙는 순서대로. */
  accidentals: NoteName[];
}

/**
 * 메이저 조의 조표. 5도권 표기(FIFTH_NAMES)를 따른다: C~F♯는 샵 0~6개, D♭~F는 플랫 5~1개.
 */
export function keySignature(majorPc: PitchClass): KeySignature {
  assertPitchClass(majorPc);
  const idx = FIFTH_NAMES.findIndex((n) => pitchClassOf(n) === majorPc);
  if (idx === 0) return { kind: 'none', count: 0, accidentals: [] };
  if (idx <= 6) return { kind: 'sharp', count: idx, accidentals: SHARP_ORDER.slice(0, idx) };
  const flats = 12 - idx;
  return { kind: 'flat', count: flats, accidentals: FLAT_ORDER.slice(0, flats) };
}

/** 나란한조(같은 조표의 단조) 으뜸음: 메이저 으뜸음에서 단3도 아래. */
export const relativeMinor = (majorPc: PitchClass): PitchClass => {
  assertPitchClass(majorPc);
  return mod12(majorPc + 9);
};

export const DIATONIC_NUMERALS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'] as const;
export const DIATONIC_QUALITIES: readonly ChordQuality[] = [
  'Major',
  'Minor',
  'Minor',
  'Major',
  'Major',
  'Minor',
  'dim',
];

export interface DiatonicChord {
  degree: number;
  numeral: (typeof DIATONIC_NUMERALS)[number];
  root: PitchClass;
  quality: ChordQuality;
}

/** 메이저 조의 다이어토닉 3화음 (도수 1~7). */
export function diatonicChord(keyPc: PitchClass, degree: number): DiatonicChord {
  assertPitchClass(keyPc);
  if (!Number.isInteger(degree) || degree < 1 || degree > 7) {
    throw new RangeError(`도수는 1~7이어야 합니다: ${degree}`);
  }
  return {
    degree,
    numeral: DIATONIC_NUMERALS[degree - 1]!,
    root: mod12(keyPc + SCALE_FORMULAS.major[degree - 1]!),
    quality: DIATONIC_QUALITIES[degree - 1]!,
  };
}
