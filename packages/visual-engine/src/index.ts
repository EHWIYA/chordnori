import { FIFTH_NAMES, ROOT_NAMES, mod12, pitchClassOf } from '@chordnori/music-engine';
import type { Midi, NoteName, PitchClass } from '@chordnori/music-engine';

/** 건반 수 (두 옥타브). */
export const PIANO_KEY_COUNT = 24;
/** 검은건반 너비 (%) — 프로토타입 Learn v0.4와 같다. */
export const BLACK_KEY_WIDTH = 7.8;

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

export interface PianoKey {
  midi: Midi;
  black: boolean;
  /** 건반에 쓰는 음이름 (기본 표기). */
  label: NoteName;
  /** 스크린리더용 이름 (예: C♯4). */
  ariaLabel: string;
  /** 건반 전체 너비 기준 왼쪽 위치·너비 (%). */
  left: number;
  width: number;
}

export type KeyState = 'on' | 'bass';

/** C에서 시작하는 24건반 좌표. */
export function pianoKeys(start: Midi): PianoKey[] {
  if (
    !Number.isInteger(start) ||
    mod12(start) !== 0 ||
    start < 0 ||
    start + PIANO_KEY_COUNT > 128
  ) {
    throw new RangeError(`건반 시작음은 0~104 사이의 C여야 합니다: ${start}`);
  }
  const midis = Array.from({ length: PIANO_KEY_COUNT }, (_, i) => start + i);
  const whites = midis.filter((m) => !BLACK_PCS.has(mod12(m)));
  const whiteWidth = 100 / whites.length;
  return midis.map((midi) => {
    const black = BLACK_PCS.has(mod12(midi));
    const whitesBefore = whites.filter((w) => w < midi).length;
    const label = ROOT_NAMES[mod12(midi)]!;
    return {
      midi,
      black,
      label,
      ariaLabel: `${label}${Math.floor(midi / 12) - 1}`,
      left: black
        ? (whitesBefore / whites.length) * 100 - BLACK_KEY_WIDTH / 2
        : whitesBefore * whiteWidth,
      width: black ? BLACK_KEY_WIDTH : whiteWidth,
    };
  });
}

/** 음표를 모두 보여 줄 건반 시작음: 최저음이 속한 옥타브의 C (음이 없으면 C4). */
export function pianoStart(notes: readonly Midi[]): Midi {
  if (notes.length === 0) return 60;
  return Math.floor(Math.min(...notes) / 12) * 12;
}

/** 눌린 건반 상태. 최저음(bass)은 따로 표시한다. */
export function keyStates(notes: readonly Midi[], bass?: Midi): Map<Midi, KeyState> {
  return new Map(notes.map((m) => [m, m === bass ? 'bass' : 'on']));
}

export interface CircleGeometry {
  cx: number;
  cy: number;
  r: number;
}

export interface CircleNode {
  index: number;
  pc: PitchClass;
  label: NoteName;
  x: number;
  y: number;
}

/** 5도권 12조성 좌표: C가 맨 위, 시계 방향 30도 간격(상행). */
export function circleNodes({ cx, cy, r }: CircleGeometry): CircleNode[] {
  return FIFTH_NAMES.map((label, index) => {
    const a = ((index * 30 - 90) * Math.PI) / 180;
    return {
      index,
      pc: pitchClassOf(label),
      label,
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    };
  });
}

const indexOfPc = (pc: PitchClass) => FIFTH_NAMES.findIndex((n) => pitchClassOf(n) === pc);

/** 선택한 조성에서 다음 조성으로 가는 화살표 (상행=시계, 하행=반시계). */
export function circleArrow(pc: PitchClass, dir: 1 | -1) {
  const from = indexOfPc(mod12(pc));
  const to = (from + dir + 12) % 12;
  return { from, to, fromPc: mod12(pc), toPc: pitchClassOf(FIFTH_NAMES[to]!) };
}

/** 숏츠 5도권 장면: 음표 순서대로 지나는 조성 경로. */
export function stageCircle(notes: readonly Midi[], geometry: CircleGeometry) {
  const nodes = circleNodes(geometry);
  const path = notes.map((m) => nodes[indexOfPc(mod12(m))]!);
  return { nodes, path, active: path.map((n) => n.index) };
}
