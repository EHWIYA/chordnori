/** 동시에 울릴 수 있는 최대 음 수. */
export const MAX_VOICES = 8;
/** 아르페지오 기본 간격(초)과 음 길이 — 프로토타입 Learn v0.4와 같다. */
export const ARPEGGIO_STEP = 0.33;
export const NOTE_DURATION = 0.85;

/** 재생 예약 단위. time은 재생 시작 기준 상대 시간(초). */
export interface NoteEvent {
  midi: number;
  time: number;
  duration: number;
  velocity: number;
}

/** 앱별 어댑터(Tone.js, RN Audio API)가 구현하는 출력 계약. */
export interface AudioOutput {
  /** 사용자 동작 안에서 호출해야 한다 (브라우저 자동재생 정책). */
  unlock(): Promise<void>;
  play(events: readonly NoteEvent[]): void;
  /** 예약된 음을 모두 정리한다 (정지·탐색·백그라운드 전환 시). */
  stopAll(): void;
  setVolume(volume: number): void;
}

const TONE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function assertMidi(m: number): void {
  if (!Number.isInteger(m) || m < 0 || m > 127)
    throw new RangeError(`MIDI는 0~127 정수여야 합니다: ${m}`);
}

export function midiToFrequency(m: number): number {
  assertMidi(m);
  return 440 * 2 ** ((m - 69) / 12);
}

/** Tone.js 음이름 (예: 61 → C#4). */
export function midiToToneName(m: number): string {
  assertMidi(m);
  return `${TONE_NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
}

export function clampVolume(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

interface EventOptions {
  at?: number;
  duration?: number;
  velocity?: number;
}

const unique = (notes: readonly number[]) => {
  notes.forEach(assertMidi);
  return [...new Set(notes)].slice(0, MAX_VOICES);
};

/** 코드: 모든 음을 같은 시각에. 음 수가 많을수록 세기를 1/√n로 줄인다. */
export function chordEvents(notes: readonly number[], o: EventOptions = {}): NoteEvent[] {
  const ns = unique(notes);
  const velocity = (o.velocity ?? 0.8) / Math.sqrt(Math.max(ns.length, 1));
  return ns.map((midi) => ({
    midi,
    time: o.at ?? 0,
    duration: o.duration ?? NOTE_DURATION,
    velocity,
  }));
}

/** 아르페지오: 간격(step)마다 한 음씩. */
export function arpeggioEvents(
  notes: readonly number[],
  o: EventOptions & { step?: number } = {},
): NoteEvent[] {
  const step = o.step ?? ARPEGGIO_STEP;
  return unique(notes).map((midi, i) => ({
    midi,
    time: Math.round(((o.at ?? 0) + i * step) * 1000) / 1000,
    duration: o.duration ?? NOTE_DURATION,
    velocity: o.velocity ?? 0.8,
  }));
}

/** 숏츠 구간 소리: 건반 강의는 코드, 5도권 강의는 근음을 차례로. */
export function stepEvents(visual: 'piano' | 'circle', notes: readonly number[]): NoteEvent[] {
  return visual === 'circle' ? arpeggioEvents(notes) : chordEvents(notes);
}

/** 강의 주제의 재생 방식으로 장면 음을 만든다: 코드는 함께, 음계·음정·진행은 차례로. */
export function playbackEvents(kind: 'chord' | 'arpeggio', notes: readonly number[]): NoteEvent[] {
  return kind === 'arpeggio' ? arpeggioEvents(notes) : chordEvents(notes);
}
