import {
  LETTERS,
  NATURAL_PC,
  assertPitchClass,
  formatNoteName,
  mod12,
  parseNoteName,
} from './pitch.js';
import type { Midi, NoteName, PitchClass } from './pitch.js';

export const CHORD_QUALITIES = ['Major', 'Minor', 'dim', 'aug', 'Maj7', 'm7', '7', 'm7♭5'] as const;
export type ChordQuality = (typeof CHORD_QUALITIES)[number];

/** 근음 기준 반음 공식 (명세 5장). */
export const CHORD_FORMULAS: Readonly<Record<ChordQuality, readonly number[]>> = {
  Major: [0, 4, 7],
  Minor: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  Maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  '7': [0, 4, 7, 10],
  'm7♭5': [0, 3, 6, 10],
};

/** 코드 구성음의 음도(근음=0, 3음=2, 5음=4, 7음=6) — 철자 글자 계산용. */
const DEGREES = [0, 2, 4, 6] as const;

/** 근음 MIDI 기준 옥타브 (C4). 프로토타입과 같이 60+근음에서 시작한다. */
export const BASE_MIDI: Midi = 60;

export interface Voicing {
  quality: ChordQuality;
  root: PitchClass;
  inversion: number;
  /** 오름차순 MIDI 노트. */
  midi: Midi[];
  /** 최저음의 피치 클래스. */
  bass: PitchClass;
}

export function isChordQuality(value: unknown): value is ChordQuality {
  return typeof value === 'string' && (CHORD_QUALITIES as readonly string[]).includes(value);
}

function formulaOf(quality: ChordQuality): readonly number[] {
  if (!isChordQuality(quality)) throw new RangeError(`지원하지 않는 코드 종류입니다: ${quality}`);
  return CHORD_FORMULAS[quality];
}

/** 근음·종류·전위로 보이싱을 만든다. 전위는 최저음을 한 옥타브씩 올린다. */
export function chord(root: PitchClass, quality: ChordQuality, inversion = 0): Voicing {
  assertPitchClass(root);
  const formula = formulaOf(quality);
  if (!Number.isInteger(inversion) || inversion < 0 || inversion >= formula.length) {
    throw new RangeError(`${quality}의 전위는 0~${formula.length - 1}이어야 합니다: ${inversion}`);
  }
  const midi = formula.map((i) => BASE_MIDI + root + i);
  for (let i = 0; i < inversion; i++) midi.push(midi.shift()! + 12);
  return { quality, root, inversion, midi, bass: mod12(midi[0]!) };
}

/** 근음 철자를 기준으로 구성음 철자를 낸다 (예: C♯ aug → C♯ E♯ G♯♯). */
export function spellChord(rootSpelling: NoteName, quality: ChordQuality): NoteName[] {
  const formula = formulaOf(quality);
  const { letter, accidental } = parseNoteName(rootSpelling);
  const rootPc = mod12(NATURAL_PC[letter] + accidental);
  const rootIdx = LETTERS.indexOf(letter);
  return formula.map((interval, j) => {
    const toneLetter = LETTERS[(rootIdx + DEGREES[j]!) % 7]!;
    let delta = mod12(rootPc + interval - NATURAL_PC[toneLetter]);
    if (delta > 6) delta -= 12;
    return formatNoteName(toneLetter, delta);
  });
}
