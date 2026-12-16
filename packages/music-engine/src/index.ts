import { Chord } from 'tonal';

export * from './pitch.js';
export * from './chord.js';
export * from './circle.js';
export * from './theory.js';

/** 코드 기호의 구성음 이름 (예: Cmaj7 → C E G B). api `/health` 점검용. */
export function chordNoteNames(symbol: string): string[] {
  return Chord.get(symbol).notes;
}
