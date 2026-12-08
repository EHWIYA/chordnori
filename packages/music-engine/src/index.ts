import { Chord } from 'tonal';

/** 코드 기호의 구성음 이름 (예: Cmaj7 → C E G B). */
export function chordNoteNames(symbol: string): string[] {
  return Chord.get(symbol).notes;
}
