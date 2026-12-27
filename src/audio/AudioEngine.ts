import { MAX_TIER } from '../shared/balance';
import type { PickupKind } from '../shared/types';

interface ToneOpts {
  freq: number;
  to?: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  attack?: number;
  bus?: GainNode | null;
}

interface NoiseOpts {
  dur: number;
  gain?: number;
  type?: BiquadFilterType;
  f0?: number;
  f1?: number;
  q?: number;
  delay?: number;
  bus?: GainNode | null;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Scale (D minor-ish) used by the ambient synth loop. */
const ARP_NOTES = [293.66, 349.23, 440.0, 523.25, 587.33, 698.46, 783.99];
const ARP_PATTERN = [0, 2, 4, 3, 1, 2, 5, 4, 0, 3, 6, 4, 2, 5, 3, 1];
const PAD_CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [73.42, 110.0, 174.61, 220.0],
  [58.27, 87.31, 146.83, 220.0],
  [65.41, 98.0, 155.56, 196.0],
  [55.0, 82.41, 130.81, 196.0],
];

/**
 * Fully procedural Web Audio sound engine: synthesized SFX + a quiet ambient
 * synth loop. No external audio assets. Degrades silently if Web Audio is
 * unavailable or the context is still locked by autoplay policy.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private readonly lastAt = new Map<string, number>();
  private muted: boolean;
  private failed = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmStarted = false;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Call from a user gesture to create/resume the AudioContext. */
  unlock(): void {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    if (this.ctx && !this.bgmStarted) this.startBgm();
  }

  private init(): void {
    if (this.failed || this.ctx) return;
    try {
      if (typeof window.AudioContext === 'undefined') {
        this.failed = true;
        return;
      }
      const ctx = new window.AudioContext({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.85;
      master.connect(ctx.destination);

      const sfx = ctx.createGain();
      sfx.gain.value = 0.9;
      sfx.connect(master);

      const music = ctx.createGain();
      music.gain.value = 0.3;
      music.connect(master);

      this.ctx = ctx;
      this.master = master;
      this.sfxBus = sfx;
      this.musicBus = music;
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, t, 0.03);
    }
  }

  private ready(): boolean {
    return !this.muted && !!this.ctx && !!this.sfxBus;
  }

  private throttled(key: string, minMs: number): boolean {
    const now = performance.now();
    const last = this.lastAt.get(key);
    if (last !== undefined && now - last < minMs) return true;
    this.lastAt.set(key, now);
    return false;
  }

  // ── Building blocks ─────────────────────────────────────────────────────────
  private tone(o: ToneOpts): void {
    const ctx = this.ctx;
    const bus = o.bus ?? this.sfxBus;
    if (!ctx || !bus) return;
    try {
      const t0 = ctx.currentTime + (o.delay ?? 0);
      const dur = Math.max(0.02, o.dur);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = o.type ?? 'sine';
      const f0 = Math.max(20, o.freq);
      osc.frequency.setValueAtTime(f0, t0);
      if (o.to !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      }
      const peak = Math.max(0.0002, o.gain ?? 0.12);
      const atk = clamp(o.attack ?? 0.008, 0.001, dur * 0.6);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(bus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* oscillator limit reached — ignore */
    }
  }

  private noiseBuffer(): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (this.noiseBuf) return this.noiseBuf;
    try {
      const len = Math.floor(ctx.sampleRate * 0.7);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      return buf;
    } catch {
      return null;
    }
  }

  private noise(o: NoiseOpts): void {
    const ctx = this.ctx;
    const bus = o.bus ?? this.sfxBus;
    if (!ctx || !bus) return;
    const buf = this.noiseBuffer();
    if (!buf) return;
    try {
      const t0 = ctx.currentTime + (o.delay ?? 0);
      const dur = Math.max(0.02, o.dur);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = o.type ?? 'bandpass';
      filter.Q.value = o.q ?? 1;
      filter.frequency.setValueAtTime(Math.max(30, o.f0 ?? 800), t0);
      if (o.f1 !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t0 + dur);
      }
      const g = ctx.createGain();
      const peak = Math.max(0.0002, o.gain ?? 0.12);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(bus);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
    } catch {
      /* ignore */
    }
  }

  // ── SFX ─────────────────────────────────────────────────────────────────────
  playClick(): void {
    if (!this.ready() || this.throttled('click', 35)) return;
    this.tone({ freq: 660, to: 520, dur: 0.06, type: 'triangle', gain: 0.08 });
  }

  playSlash(tier: number): void {
    if (!this.ready() || this.throttled('slash', 65)) return;
    const norm = clamp(tier, 0, MAX_TIER) / Math.max(1, MAX_TIER);
    const t = norm * 11;
    const base = 520 + t * 38;
    this.noise({ dur: 0.15, gain: 0.2, type: 'bandpass', f0: base * 2.4, f1: base * 0.7, q: 1.1 });
    this.tone({ freq: base, to: base * 0.45, dur: 0.13, type: 'sawtooth', gain: 0.055 });
    if (norm >= 0.48) {
      this.tone({ freq: base * 2.2, to: base * 1.1, dur: 0.12, type: 'triangle', gain: 0.045 });
    }
  }

  playHit(heavy: boolean): void {
    if (!this.ready() || this.throttled(heavy ? 'hit-h' : 'hit', 45)) return;
    const g = heavy ? 1.25 : 1;
    this.noise({ dur: heavy ? 0.14 : 0.09, gain: 0.2 * g, type: 'highpass', f0: 1400 });
    this.tone({ freq: 980, to: 340, dur: 0.17, type: 'triangle', gain: 0.15 * g });
    this.tone({ freq: 1460, to: 520, dur: 0.12, type: 'square', gain: 0.045 * g });
    this.tone({ freq: 150, to: 55, dur: heavy ? 0.22 : 0.13, type: 'sine', gain: 0.22 * g });
  }

  playDash(): void {
    if (!this.ready() || this.throttled('dash', 80)) return;
    this.noise({ dur: 0.2, gain: 0.18, type: 'bandpass', f0: 340, f1: 1900, q: 1.4 });
    this.tone({ freq: 170, to: 480, dur: 0.17, type: 'sine', gain: 0.09 });
  }

  playEvolve(): void {
    if (!this.ready()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.4, type: 'triangle', gain: 0.11, delay: i * 0.075, attack: 0.02 });
      this.tone({ freq: f * 2, dur: 0.3, type: 'sine', gain: 0.035, delay: i * 0.075, attack: 0.02 });
    });
    this.tone({ freq: 130.81, to: 261.63, dur: 0.65, type: 'sawtooth', gain: 0.06, attack: 0.12 });
    this.noise({ dur: 0.55, gain: 0.07, type: 'highpass', f0: 3200, delay: 0.05 });
  }

  playDeath(): void {
    if (!this.ready()) return;
    this.tone({ freq: 140, to: 36, dur: 0.55, type: 'sine', gain: 0.36 });
    this.tone({ freq: 320, to: 60, dur: 0.42, type: 'sawtooth', gain: 0.08 });
    this.noise({ dur: 0.5, gain: 0.26, type: 'lowpass', f0: 1800, f1: 180 });
  }

  playRespawn(): void {
    if (!this.ready()) return;
    this.tone({ freq: 330, to: 880, dur: 0.32, type: 'triangle', gain: 0.11 });
    this.tone({ freq: 1318.5, dur: 0.3, type: 'sine', gain: 0.06, delay: 0.14 });
  }

  playPickup(kind: PickupKind | string): void {
    if (!this.ready()) return;
    if (kind === 'xp') {
      if (this.throttled('pick-xp', 45)) return;
      this.tone({ freq: 900, to: 1320, dur: 0.08, type: 'sine', gain: 0.07 });
      return;
    }
    if (this.throttled(`pick-${kind}`, 120)) return;
    if (kind === 'heal') {
      [523.25, 659.25, 783.99].forEach((f, i) => this.tone({ freq: f, dur: 0.25, type: 'sine', gain: 0.09, delay: i * 0.05 }));
    } else if (kind === 'haste') {
      this.tone({ freq: 620, to: 1400, dur: 0.18, type: 'triangle', gain: 0.11 });
      this.noise({ dur: 0.16, gain: 0.09, type: 'bandpass', f0: 800, f1: 2600 });
    } else if (kind === 'xpBig') {
      [784, 988, 1175, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.16, type: 'sine', gain: 0.08, delay: i * 0.045 }));
    } else if (kind === 'shield') {
      this.tone({ freq: 330, to: 660, dur: 0.22, type: 'sine', gain: 0.11 });
      this.tone({ freq: 990, dur: 0.3, type: 'triangle', gain: 0.05, delay: 0.05 });
    } else if (kind === 'fury' || kind === 'fireAura') {
      this.tone({ freq: 170, to: 390, dur: 0.2, type: 'sawtooth', gain: 0.12 });
      this.noise({ dur: 0.2, gain: 0.12, type: 'lowpass', f0: 900, f1: 250 });
    } else if (kind === 'giantBlade') {
      this.tone({ freq: 130, to: 260, dur: 0.26, type: 'square', gain: 0.08 });
      this.noise({ dur: 0.18, gain: 0.1, type: 'highpass', f0: 600, f1: 2200 });
    } else if (kind === 'lifesteal') {
      this.tone({ freq: 440, to: 220, dur: 0.24, type: 'sine', gain: 0.11 });
    } else if (kind === 'frost' || kind === 'chrono') {
      this.tone({ freq: 1320, to: 660, dur: 0.26, type: 'sine', gain: 0.08 });
      this.noise({ dur: 0.22, gain: 0.06, type: 'highpass', f0: 2400, f1: 1200 });
    } else if (kind === 'chainLightning') {
      this.noise({ dur: 0.16, gain: 0.13, type: 'bandpass', f0: 2800, f1: 900 });
      this.tone({ freq: 1200, to: 300, dur: 0.14, type: 'sawtooth', gain: 0.08 });
    } else if (kind === 'blackHole') {
      this.tone({ freq: 220, to: 55, dur: 0.5, type: 'sine', gain: 0.14 });
    } else if (kind === 'shadowClone' || kind === 'stealth') {
      this.tone({ freq: 520, to: 320, dur: 0.2, type: 'triangle', gain: 0.09 });
      this.noise({ dur: 0.14, gain: 0.05, type: 'bandpass', f0: 1200, f1: 500 });
    } else if (kind === 'magnet') {
      this.tone({ freq: 400, to: 1000, dur: 0.22, type: 'triangle', gain: 0.1 });
    } else if (kind === 'novaBomb') {
      this.tone({ freq: 160, to: 40, dur: 0.42, type: 'sine', gain: 0.16 });
      this.noise({ dur: 0.36, gain: 0.14, type: 'lowpass', f0: 1800, f1: 180 });
    } else if (kind === 'phoenix') {
      [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone({ freq: f, dur: 0.34, type: 'triangle', gain: 0.1, delay: i * 0.06 }));
      this.noise({ dur: 0.4, gain: 0.08, type: 'bandpass', f0: 700, f1: 3200 });
    } else if (kind === 'blink') {
      this.tone({ freq: 1500, to: 400, dur: 0.12, type: 'sine', gain: 0.1 });
      this.tone({ freq: 600, to: 1600, dur: 0.14, type: 'triangle', gain: 0.08, delay: 0.05 });
    } else if (kind === 'orbitingBlades') {
      this.tone({ freq: 880, to: 660, dur: 0.18, type: 'square', gain: 0.05 });
      this.noise({ dur: 0.2, gain: 0.09, type: 'highpass', f0: 1800, f1: 900 });
    } else {
      this.tone({ freq: 170, to: 390, dur: 0.2, type: 'sawtooth', gain: 0.12 });
      this.noise({ dur: 0.2, gain: 0.12, type: 'lowpass', f0: 900, f1: 250 });
    }
  }

  playCountdown(final: boolean): void {
    if (!this.ready()) return;
    if (final) {
      this.tone({ freq: 783.99, dur: 0.35, type: 'triangle', gain: 0.16 });
      this.tone({ freq: 1046.5, dur: 0.4, type: 'sine', gain: 0.1, delay: 0.02 });
    } else {
      this.tone({ freq: 523.25, dur: 0.12, type: 'square', gain: 0.07 });
      this.tone({ freq: 523.25, dur: 0.16, type: 'sine', gain: 0.1 });
    }
  }

  playSuddenDeath(): void {
    if (!this.ready()) return;
    this.tone({ freq: 196, to: 98, dur: 0.7, type: 'sawtooth', gain: 0.12 });
    this.tone({ freq: 392, to: 196, dur: 0.5, type: 'triangle', gain: 0.09, delay: 0.12 });
    this.noise({ dur: 0.7, gain: 0.12, type: 'lowpass', f0: 1200, f1: 200 });
  }

  playWin(): void {
    if (!this.ready()) return;
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    seq.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.12, delay: i * 0.1, attack: 0.015 });
      this.tone({ freq: f / 2, dur: 0.45, type: 'sawtooth', gain: 0.04, delay: i * 0.1 });
    });
  }

  playLose(): void {
    if (!this.ready()) return;
    const seq = [440, 349.23, 293.66, 220];
    seq.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.5, type: 'sawtooth', gain: 0.07, delay: i * 0.16, attack: 0.03 });
      this.tone({ freq: f / 2, dur: 0.5, type: 'sine', gain: 0.09, delay: i * 0.16, attack: 0.03 });
    });
  }

  /** Tiếng trừ EXP ngắn (Lướt / Tăng tốc). */
  playExpSpend(): void {
    if (!this.ready() || this.throttled('exp-spend', 90)) return;
    this.tone({ freq: 880, to: 440, dur: 0.12, type: 'triangle', gain: 0.07, attack: 0.005 });
    this.tone({ freq: 660, to: 330, dur: 0.1, type: 'sine', gain: 0.045, delay: 0.03 });
  }

  /** Chuông nhỏ khi EXP đầy → lên cấp EXP. */
  playExpLevelUp(): void {
    if (!this.ready() || this.throttled('exp-levelup', 200)) return;
    const seq = [783.99, 987.77, 1174.66, 1567.98];
    seq.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.085, delay: i * 0.055, attack: 0.008 });
    });
    this.tone({ freq: 392, dur: 0.3, type: 'triangle', gain: 0.05, delay: 0.04 });
  }

  /** Tiếng "tịch" trầm khi bấm Lướt mà không đủ EXP. */
  playExpDeny(): void {
    if (!this.ready() || this.throttled('exp-deny', 140)) return;
    this.tone({ freq: 190, to: 130, dur: 0.13, type: 'sawtooth', gain: 0.06, attack: 0.004 });
    this.tone({ freq: 110, dur: 0.1, type: 'square', gain: 0.03, delay: 0.05 });
  }

  playNotice(): void {
    if (!this.ready() || this.throttled('notice', 180)) return;
    this.tone({ freq: 659.25, dur: 0.16, type: 'sine', gain: 0.07 });
    this.tone({ freq: 880, dur: 0.22, type: 'sine', gain: 0.06, delay: 0.09 });
  }

  // ── Ambient BGM (procedural synth loop) ─────────────────────────────────────
  startBgm(): void {
    if (this.bgmStarted) return;
    this.bgmStarted = true;
    this.bgmStep = 0;
    this.bgmTimer = window.setInterval(() => this.bgmTick(), 320);
    this.bgmTick();
  }

  private bgmTick(): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus || this.muted) {
      this.bgmStep++;
      return;
    }
    const step = this.bgmStep++;
    const bar = 16;
    // Slow pad chord every bar.
    if (step % bar === 0) {
      const chord = PAD_CHORDS[Math.floor(step / bar) % PAD_CHORDS.length]!;
      for (let i = 0; i < chord.length; i++) {
        this.tone({
          freq: chord[i]!, dur: 5.4, type: i === 0 ? 'sine' : 'sawtooth',
          gain: i === 0 ? 0.11 : 0.032, attack: 0.9, bus,
        });
      }
    }
    // Gentle bass pulse on beats 0 and 8.
    if (step % 8 === 0) {
      this.tone({ freq: 73.42, to: 73.42, dur: 1.6, type: 'sine', gain: 0.11, attack: 0.08, bus });
    }
    // Sparse arpeggio plucks with a soft echo.
    if (step % 2 === 0) {
      const idx = ARP_PATTERN[Math.floor(step / 2) % ARP_PATTERN.length]!;
      const f = ARP_NOTES[idx]!;
      this.tone({ freq: f, dur: 0.55, type: 'triangle', gain: 0.045, attack: 0.012, bus });
      this.tone({ freq: f, dur: 0.5, type: 'sine', gain: 0.018, attack: 0.02, delay: 0.32, bus });
    }
    // Subtle airy noise shimmer every bar.
    if (step % bar === 8) {
      this.noise({ dur: 1.8, gain: 0.022, type: 'bandpass', f0: 2400, f1: 3600, q: 0.7, bus });
    }
  }

  stopBgm(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.bgmStarted = false;
  }

  destroy(): void {
    this.stopBgm();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.noiseBuf = null;
    if (ctx) {
      try { void ctx.close(); } catch { /* ignore */ }
    }
  }
}
