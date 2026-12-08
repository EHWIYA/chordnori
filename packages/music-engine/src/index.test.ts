import { describe, expect, it } from 'vitest';
import { chordNoteNames } from './index.js';

describe('music-engine', () => {
  it('Tonal로 코드 구성음을 구한다', () => {
    expect(chordNoteNames('Cmaj7')).toEqual(['C', 'E', 'G', 'B']);
    expect(chordNoteNames('Bbm7b5')).toEqual(['Bb', 'Db', 'Fb', 'Ab']);
  });
});
