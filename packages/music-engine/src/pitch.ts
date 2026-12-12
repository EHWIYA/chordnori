/** 피치 클래스 0..11 (C=0). 옥타브 정보가 없다. */
export type PitchClass = number;
/** MIDI 노트 번호 0..127 (C4=60). */
export type Midi = number;
/** 음이름 표기. 화면 표기는 ♯/♭(U+266F/U+266D), 입력은 #/b도 받는다. */
export type NoteName = string;
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

export const LETTERS: readonly Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** 각 글자의 자연음 피치 클래스. */
export const NATURAL_PC: Readonly<Record<Letter, PitchClass>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** 피치 클래스별 기본 근음 표기 (프로토타입 Studio v0.3 기준, 교수법 검수 대상). */
export const ROOT_NAMES: readonly NoteName[] = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
];

/** 5도권 표기: C부터 상행(+7) 순서 (프로토타입 기준). */
export const FIFTH_NAMES: readonly NoteName[] = [
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F♯',
  'D♭',
  'A♭',
  'E♭',
  'B♭',
  'F',
];

export const mod12 = (n: number): PitchClass => ((n % 12) + 12) % 12;

export function assertPitchClass(pc: number): asserts pc is PitchClass {
  if (!Number.isInteger(pc) || pc < 0 || pc > 11) {
    throw new RangeError(`피치 클래스는 0~11 정수여야 합니다: ${pc}`);
  }
}

const NOTE_PATTERN = /^([A-G])(♯{1,2}|♭{1,2}|#{1,2}|b{1,2})?$/u;

/** 음이름을 글자와 변화량(+올림/-내림)으로 나눈다. */
export function parseNoteName(name: NoteName): { letter: Letter; accidental: number } {
  const m = NOTE_PATTERN.exec(name);
  if (!m) throw new RangeError(`지원하지 않는 음이름입니다: "${name}"`);
  const acc = m[2] ?? '';
  const sign = acc.startsWith('♯') || acc.startsWith('#') ? 1 : -1;
  return { letter: m[1] as Letter, accidental: acc.length === 0 ? 0 : sign * [...acc].length };
}

export function formatNoteName(letter: Letter, accidental: number): NoteName {
  return letter + (accidental > 0 ? '♯'.repeat(accidental) : '♭'.repeat(-accidental));
}

export function pitchClassOf(name: NoteName): PitchClass {
  const { letter, accidental } = parseNoteName(name);
  return mod12(NATURAL_PC[letter] + accidental);
}

/** ♯/♭ 표기를 Tonal 등 ASCII 표기(#/b)로 바꾼다. */
export const toAsciiName = (name: NoteName): string =>
  name.replaceAll('♯', '#').replaceAll('♭', 'b');

/** ASCII 표기(#/b)를 ♯/♭ 표기로 바꾼다. */
export const fromAsciiName = (name: string): NoteName =>
  name.replace(/^([A-G])(#+|b+)?$/u, (_, l: string, acc: string | undefined) =>
    formatNoteName(l as Letter, acc ? (acc[0] === '#' ? acc.length : -acc.length) : 0),
  );
