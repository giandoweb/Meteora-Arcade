import { MeteorSize } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private lastShotAt = 0;
  private lastWarningAt = 0;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const duration = 0.6;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private canPlay(): boolean {
    return !this.muted && this.ctx !== null && this.ctx.state === 'running';
  }

  public playShoot(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotAt < 0.06) return;
    this.lastShotAt = now;

    // Crisp retro-orbital plasma bolt chirp
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const startFreq = 760 + (Math.random() - 0.5) * 90;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.085);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

    // Subtle mechanical snap
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.Q.setValueAtTime(2.5, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.035, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.035);
    }
  }

  public playRockHit(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playMeteorBreak(size: MeteorSize): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (size === 'piccolo') {
      // Bright mineral ping for high-value small fragments (+250 pt)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620 + Math.random() * 60, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.09);

      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);

      const harm = this.ctx.createOscillator();
      const hGain = this.ctx.createGain();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(930, now + 0.02);
      harm.frequency.exponentialRampToValueAtTime(1560, now + 0.12);
      hGain.gain.setValueAtTime(0.045, now + 0.02);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      harm.connect(hGain);
      hGain.connect(this.ctx.destination);
      harm.start(now + 0.02);
      harm.stop(now + 0.15);
    }

    const config: Record<MeteorSize, { freq: number; dur: number; cutoff: number; vol: number }> = {
      colosso: { freq: 92, dur: 0.42, cutoff: 420, vol: 0.2 },
      grande: { freq: 118, dur: 0.3, cutoff: 580, vol: 0.16 },
      medio: { freq: 155, dur: 0.2, cutoff: 820, vol: 0.12 },
      piccolo: { freq: 240, dur: 0.12, cutoff: 1400, vol: 0.075 },
    };
    const cfg = config[size];

    // Deep punch oscillator
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cfg.freq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + cfg.dur * 0.85);
    oGain.gain.setValueAtTime(cfg.vol * 0.9, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur * 0.9);
    osc.connect(oGain);
    oGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + cfg.dur);

    // Filtered rock debris crackle
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cfg.cutoff, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + cfg.dur);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(cfg.vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + cfg.dur + 0.02);
    }
  }

  public playLevelUp(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 587.33]; // Warm A4 -> D5 orbital beacon

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playDangerTick(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWarningAt < 0.72) return;
    this.lastWarningAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.07);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playLifeLost(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.36);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(130, now + 0.36);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'lowpass';
      nFilter.frequency.setValueAtTime(750, now);
      nFilter.frequency.exponentialRampToValueAtTime(180, now + 0.28);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.13, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.32);
    }
  }

  public playExtraLife(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // Warm rising C5-E5-G5-C6 triad

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  public playCelestialArrival(bonusLife: boolean): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = bonusLife
      ? [392, 493.88, 587.33, 783.99, 987.77]
      : [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playCelestialBreak(isGalaxy: boolean): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const baseFreq = isGalaxy ? 140 : 108;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);

    const shimmer = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(isGalaxy ? 660 : 520, now + 0.03);
    shimmer.frequency.exponentialRampToValueAtTime(isGalaxy ? 1320 : 880, now + 0.24);
    sg.gain.setValueAtTime(0.075, now + 0.03);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    shimmer.connect(sg);
    sg.connect(this.ctx.destination);
    shimmer.start(now + 0.03);
    shimmer.stop(now + 0.32);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'lowpass';
      nFilter.frequency.setValueAtTime(920, now);
      nFilter.frequency.exponentialRampToValueAtTime(160, now + 0.38);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.42);
    }
  }

  public playSpecialBreak(kind: 'cometa' | 'navicella' | 'pianeta' | 'sole'): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (kind === 'sole') {
      // Radiant solar power-up chord
      const chord = [440, 554.37, 659.25, 880, 1108.73];
      chord.forEach((f, i) => {
        if (!this.ctx) return;
        const t = now + i * 0.045;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 1.04, t + 0.42);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.5);
      });
      return;
    }

    if (kind === 'cometa') {
      const notes = [740, 1110, 1480];
      notes.forEach((f, i) => {
        if (!this.ctx) return;
        const t = now + i * 0.035;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 1.18, t + 0.14);
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      });
    } else if (kind === 'navicella') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.34);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, now);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } else {
      // Deep resonant planetoid shatter
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.55);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.6);

      const chime = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(523.25, now + 0.04);
      chime.frequency.exponentialRampToValueAtTime(784, now + 0.26);
      cg.gain.setValueAtTime(0.08, now + 0.04);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      chime.connect(cg);
      cg.connect(this.ctx.destination);
      chime.start(now + 0.04);
      chime.stop(now + 0.4);
    }
  }

  public playGameOver(): void {
    if (!this.canPlay() || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Heavy breach sub-drop
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.65);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(75, now + 0.65);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.75);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'lowpass';
      nFilter.frequency.setValueAtTime(900, now);
      nFilter.frequency.exponentialRampToValueAtTime(140, now + 0.55);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.6);
    }
  }
}
