import { describe, expect, it } from 'vitest';
import {
  MAX_VOICES,
  arpeggioEvents,
  chordEvents,
  clampVolume,
  midiToFrequency,
  midiToToneName,
  playbackEvents,
  stepEvents,
} from './index.js';

describe('MIDI 변환', () => {
  it('A4=440Hz, C4=261.63Hz', () => {
    expect(midiToFrequency(69)).toBe(440);
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 3);
  });

  it('Tone.js 음이름은 ASCII 올림표와 옥타브를 쓴다', () => {
    expect(midiToToneName(60)).toBe('C4');
    expect(midiToToneName(61)).toBe('C#4');
    expect(midiToToneName(59)).toBe('B3');
    expect(midiToToneName(0)).toBe('C-1');
  });

  it('범위를 벗어난 MIDI는 거부한다', () => {
    expect(() => midiToToneName(128)).toThrow(RangeError);
    expect(() => midiToFrequency(-1)).toThrow(RangeError);
  });
});

describe('노트 이벤트', () => {
  it('코드는 같은 시각에 함께, 음 수가 많을수록 세기를 줄인다', () => {
    const e = chordEvents([60, 64, 67], { at: 0.5 });
    expect(e.map((x) => x.time)).toEqual([0.5, 0.5, 0.5]);
    expect(e.map((x) => x.midi)).toEqual([60, 64, 67]);
    expect(e[0]!.velocity).toBeCloseTo(0.8 / Math.sqrt(3), 6);
  });

  it('아르페지오는 간격만큼 차례로 울린다 (기본 0.33초, 프로토타입과 같음)', () => {
    const e = arpeggioEvents([60, 65, 70]);
    expect(e.map((x) => x.time)).toEqual([0, 0.33, 0.66]);
    expect(e.every((x) => x.duration === 0.85)).toBe(true);
  });

  it('동시 발음은 최대 8음으로 자르고, 중복 음은 하나로 합친다', () => {
    expect(MAX_VOICES).toBe(8);
    const many = chordEvents([48, 50, 52, 53, 55, 57, 59, 60, 62, 64]);
    expect(many).toHaveLength(8);
    expect(chordEvents([60, 60, 64]).map((x) => x.midi)).toEqual([60, 64]);
  });

  it('빈 음표는 이벤트가 없다', () => {
    expect(chordEvents([])).toEqual([]);
  });

  it('숏츠 구간: 건반 강의는 코드, 5도권 강의는 근음을 차례로', () => {
    expect(stepEvents('piano', [60, 64, 67]).map((x) => x.time)).toEqual([0, 0, 0]);
    expect(stepEvents('circle', [60, 67, 62]).map((x) => x.time)).toEqual([0, 0.33, 0.66]);
    expect(playbackEvents('chord', [60, 64, 67]).map((x) => x.time)).toEqual([0, 0, 0]);
    expect(playbackEvents('arpeggio', [60, 62, 64]).map((x) => x.time)).toEqual([0, 0.33, 0.66]);
  });

  it('볼륨은 0~1로 자른다', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(0.4)).toBe(0.4);
  });
});
