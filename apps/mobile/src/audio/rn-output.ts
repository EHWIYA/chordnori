import { MAX_VOICES, clampVolume, midiToFrequency } from '@chordnori/audio-engine';
import type { AudioOutput, NoteEvent } from '@chordnori/audio-engine';
import { AudioContext } from 'react-native-audio-api';
import type { GainNode, OscillatorNode } from 'react-native-audio-api';

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
  end: number;
}

/** react-native-audio-api 어댑터. 삼각파 + 짧은 envelope (웹 Tone PolySynth와 같은 음색 방향). */
export class RnAudioOutput implements AudioOutput {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices: Voice[] = [];
  private volume = 0.8;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
      this.master.connect(this.ctx.destination);
    }
    await this.ctx.resume();
  }

  play(events: readonly NoteEvent[]): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || events.length === 0) return;
    const now = ctx.currentTime + 0.02;
    this.voices = this.voices.filter((v) => v.end > ctx.currentTime);
    for (const e of events) {
      // 동시 발음 상한: 가장 오래된 음부터 끊는다
      while (this.voices.length >= MAX_VOICES) this.silence(this.voices.shift()!, ctx.currentTime);
      const t = now + e.time;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFrequency(e.midi), t);
      const gain = ctx.createGain();
      const peak = 0.35 * e.velocity;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.01);
      gain.gain.linearRampToValueAtTime(peak * 0.4, t + 0.2);
      gain.gain.setValueAtTime(peak * 0.4, t + e.duration);
      gain.gain.linearRampToValueAtTime(0, t + e.duration + 0.5);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + e.duration + 0.55);
      this.voices.push({ osc, gain, end: t + e.duration + 0.55 });
    }
  }

  private silence(v: Voice, at: number) {
    try {
      v.gain.gain.cancelScheduledValues(at);
      v.gain.gain.setValueAtTime(0, at);
      v.osc.stop(at);
    } catch {
      // 이미 멈춘 음
    }
    v.gain.disconnect();
  }

  stopAll(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const v of this.voices) this.silence(v, ctx.currentTime);
    this.voices = [];
  }

  setVolume(v: number): void {
    this.volume = clampVolume(v);
    if (this.ctx && this.master) this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
  }
}

export const audio: AudioOutput = new RnAudioOutput();

/** 사용자 동작 안에서 소리를 낸다. */
export async function playNow(events: readonly NoteEvent[]): Promise<void> {
  await audio.unlock();
  audio.play(events);
}
