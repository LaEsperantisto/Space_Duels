import type { RoundKind } from './cards.ts';

/**
 * Sound is synthesised, like the rest of the game's assets: no audio files.
 * The context is created on the first gesture, which is what browsers allow.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return null;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, sweep = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (sweep) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + sweep), ctx.currentTime + dur);
    env.gain.setValueAtTime(0.0001, ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(env).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  private noise(dur: number, gain: number, cutoff: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const env = ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start();
  }

  ui(): void {
    this.tone(880, 0.06, 'triangle', 0.12, -200);
  }

  shot(kind: RoundKind): void {
    if (kind === 'ballistic') this.tone(320, 0.09, 'square', 0.16, -180);
    if (kind === 'explosive') this.tone(150, 0.24, 'sawtooth', 0.2, -90);
    if (kind === 'energy') this.tone(1200, 0.3, 'sine', 0.14, -700);
  }

  impact(): void {
    this.noise(0.22, 0.4, 1400);
  }

  flip(): void {
    this.noise(0.4, 0.35, 800);
    this.tone(110, 0.35, 'sawtooth', 0.14, -60);
  }

  resist(): void {
    this.tone(1500, 0.07, 'sine', 0.1, 400);
  }

  energy(): void {
    this.tone(660, 0.18, 'sine', 0.12, 320);
  }

  repair(): void {
    this.tone(520, 0.22, 'triangle', 0.14, 260);
  }

  win(): void {
    for (const [i, f] of [523, 659, 784, 1047].entries()) {
      window.setTimeout(() => this.tone(f, 0.3, 'triangle', 0.16), i * 120);
    }
  }

  lose(): void {
    for (const [i, f] of [392, 330, 262, 196].entries()) {
      window.setTimeout(() => this.tone(f, 0.36, 'sawtooth', 0.14), i * 150);
    }
  }
}

export const sound = new Sound();
