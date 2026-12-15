import { MAX_VOICES, clampVolume, midiToToneName } from '@chordnori/audio-engine';
import type { AudioOutput, NoteEvent } from '@chordnori/audio-engine';

type ToneModule = typeof import('tone');

/** 확인용 기록 (e2e가 소리 대신 예약 내용을 본다). */
export interface AudioProbe {
  unlocked: boolean;
  played: number;
  last: number[];
  stopped: number;
}
declare global {
  interface Window {
    __chordnoriAudio?: AudioProbe;
  }
}

/** Tone.js 어댑터. Tone은 첫 사용 때 불러온다 (초기 번들 축소). */
export class ToneOutput implements AudioOutput {
  private tone: ToneModule | null = null;
  private synth: InstanceType<ToneModule['PolySynth']> | null = null;
  private volume = 0.8;
  private readonly probe: AudioProbe = { unlocked: false, played: 0, last: [], stopped: 0 };

  constructor() {
    if (typeof window !== 'undefined') window.__chordnoriAudio = this.probe;
  }

  async unlock(): Promise<void> {
    this.tone ??= await import('tone');
    await this.tone.start();
    this.probe.unlocked = true;
  }

  play(events: readonly NoteEvent[]): void {
    const T = this.tone;
    if (!T || events.length === 0) return;
    if (!this.synth) {
      this.synth = new T.PolySynth({ maxPolyphony: MAX_VOICES, voice: T.Synth }).toDestination();
      this.synth.set({ envelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.6 } });
      this.synth.volume.value = T.gainToDb(this.volume);
    }
    const now = T.now() + 0.03;
    for (const e of events) {
      this.synth.triggerAttackRelease(midiToToneName(e.midi), e.duration, now + e.time, e.velocity);
    }
    this.probe.played += 1;
    this.probe.last = events.map((e) => e.midi);
  }

  stopAll(): void {
    // dispose는 아직 울리지 않은 예약 음까지 정리한다
    this.synth?.releaseAll();
    this.synth?.dispose();
    this.synth = null;
    this.probe.stopped += 1;
  }

  setVolume(v: number): void {
    this.volume = clampVolume(v);
    if (this.synth && this.tone) this.synth.volume.value = this.tone.gainToDb(this.volume);
  }
}

export const audio: AudioOutput = new ToneOutput();

/** 사용자 동작(클릭) 안에서 소리를 낸다. */
export async function playNow(events: readonly NoteEvent[]): Promise<void> {
  try {
    await audio.unlock();
    audio.play(events);
  } catch (e) {
    console.error('오디오 재생 실패', e);
    throw e;
  }
}
