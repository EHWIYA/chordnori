import {
  CHORD_FORMULAS,
  CHORD_QUALITIES,
  FIFTH_NAMES,
  chord,
  mod12,
} from '@chordnori/music-engine';
import { describe, expect, it } from 'vitest';
import {
  BLACK_KEY_WIDTH,
  circleArrow,
  circleNodes,
  keyStates,
  pianoKeys,
  pianoStart,
  stageCircle,
} from './index.js';

/** 전수 검사는 부하가 큰 CI·NAS에서 기본 5초를 넘을 수 있다 (단독 실행 1초 미만). */
const EXHAUSTIVE_TIMEOUT = 30_000;
describe('pianoKeys(start)', () => {
  const keys = pianoKeys(60);

  it('두 옥타브 24건반: 흰건반 14개, 검은건반 10개', () => {
    expect(keys).toHaveLength(24);
    expect(keys.filter((k) => !k.black)).toHaveLength(14);
    expect(keys.filter((k) => k.black).map((k) => mod12(k.midi))).toEqual([
      1, 3, 6, 8, 10, 1, 3, 6, 8, 10,
    ]);
  });

  it('검은건반 위치는 프로토타입 공식(흰건반 순번/14×100 − 3.9%)과 같다', () => {
    expect(BLACK_KEY_WIDTH).toBe(7.8);
    const csharp = keys.find((k) => k.midi === 61)!;
    expect(csharp.left).toBeCloseTo(3.243, 3);
    const asharp5 = keys.find((k) => k.midi === 82)!;
    expect(asharp5.left).toBeCloseTo((13 / 14) * 100 - 3.9, 6);
  });

  it('흰건반은 같은 너비로 순서대로 놓인다', () => {
    const whites = keys.filter((k) => !k.black);
    whites.forEach((k, i) => {
      expect(k.left).toBeCloseTo((i / 14) * 100, 6);
      expect(k.width).toBeCloseTo(100 / 14, 6);
    });
  });

  it('음이름과 옥타브 표기가 MIDI와 일치한다 (C4 = 60)', () => {
    expect(keys[0]).toMatchObject({ midi: 60, label: 'C', ariaLabel: 'C4' });
    expect(keys.find((k) => k.midi === 61)).toMatchObject({ label: 'C♯', ariaLabel: 'C♯4' });
    expect(keys.find((k) => k.midi === 70)).toMatchObject({ label: 'B♭', ariaLabel: 'B♭4' });
    expect(keys.find((k) => k.midi === 83)).toMatchObject({ label: 'B', ariaLabel: 'B5' });
  });

  it('C가 아닌 시작음과 범위를 벗어난 값은 거부한다', () => {
    expect(() => pianoKeys(62)).toThrow(RangeError);
    expect(() => pianoKeys(108)).toThrow(RangeError);
  });
});

describe('pianoStart(notes)', () => {
  it('음이 없으면 C4, 있으면 최저음이 속한 옥타브의 C', () => {
    expect(pianoStart([])).toBe(60);
    expect(pianoStart([64, 67, 72])).toBe(60);
    expect(pianoStart([55, 59, 62, 65])).toBe(48);
  });

  it('336개 코드·전위 보이싱이 모두 24건반 안에 들어간다', { timeout: EXHAUSTIVE_TIMEOUT }, () => {
    let count = 0;
    for (let root = 0; root < 12; root++) {
      for (const q of CHORD_QUALITIES) {
        for (let inv = 0; inv < CHORD_FORMULAS[q].length; inv++) {
          count++;
          const { midi } = chord(root, q, inv);
          const start = pianoStart(midi);
          const range = new Set(pianoKeys(start).map((k) => k.midi));
          expect(
            midi.every((m) => range.has(m)),
            `${root} ${q} ${inv}`,
          ).toBe(true);
        }
      }
    }
    expect(count).toBe(336);
  });
});

describe('keyStates(notes, bass)', () => {
  it('최저음은 bass, 나머지는 on, 그 외는 off', () => {
    const s = keyStates([64, 67, 72], 64);
    expect(s.get(64)).toBe('bass');
    expect(s.get(67)).toBe('on');
    expect(s.get(72)).toBe('on');
    expect(s.get(60)).toBeUndefined();
  });

  it('bass를 주지 않으면 모두 on', () => {
    expect([...keyStates([60, 64]).values()]).toEqual(['on', 'on']);
  });
});

describe('5도권 좌표', () => {
  it('12조성을 C부터 시계 방향 30도 간격으로 놓는다 (C는 맨 위)', () => {
    const nodes = circleNodes({ cx: 180, cy: 180, r: 132 });
    expect(nodes.map((n) => n.label)).toEqual([...FIFTH_NAMES]);
    expect(nodes[0]).toMatchObject({ pc: 0, x: 180, y: 48 });
    expect(nodes[3]!.x).toBeCloseTo(312, 6);
    expect(nodes[3]!.y).toBeCloseTo(180, 6);
    expect(nodes.map((n) => n.pc)).toEqual([0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]);
  });

  it('화살표는 선택한 조성에서 상행은 시계, 하행은 반시계 방향 이웃으로 간다', () => {
    expect(circleArrow(0, 1)).toEqual({ from: 0, to: 1, fromPc: 0, toPc: 7 });
    expect(circleArrow(0, -1)).toEqual({ from: 0, to: 11, fromPc: 0, toPc: 5 });
    expect(circleArrow(5, 1)).toEqual({ from: 11, to: 0, fromPc: 5, toPc: 0 });
  });

  it('숏츠 장면: 음표 순서대로 5도권 위 경로를 만든다', () => {
    const s = stageCircle([60, 65, 70], { cx: 100, cy: 100, r: 76 });
    expect(s.path.map((n) => n.label)).toEqual(['C', 'F', 'B♭']);
    expect(s.active).toEqual([0, 11, 10]);
  });
});
