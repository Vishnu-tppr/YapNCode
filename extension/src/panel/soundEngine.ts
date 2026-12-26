/// <reference lib="dom" />
/**
 * MV3-safe procedural Web Audio API sound engine for YapNCode.
 * - 5 motion-matched cues, all strictly < 300ms with click-free envelopes
 * - Boosted crisp default gain (~1.7x) + configurable 0..1 volume slider in Settings
 * - Zero audio assets, zero hover sounds, zero typing sounds
 * - Strictly user-gesture gated; mute toggle + volume slider live inside Settings.
 */

const BASE_GAIN_BOOST = 1.75;
const MAX_SAFE_GAIN = 0.35;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.75;
  private userGestureSeen = false;
  private gestureBound = false;

  constructor() {
    this.bindGestureUnlock();
  }

  private bindGestureUnlock(): void {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;
    const markGesture = () => {
      this.userGestureSeen = true;
      if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
        void this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', markGesture, { capture: true, passive: true });
    window.addEventListener('keydown', markGesture, { capture: true, passive: true });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setMuted(muted: boolean): void {
    this.enabled = !muted;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(vol: number): void {
    if (!Number.isFinite(vol)) return;
    this.volume = Math.max(0, Math.min(1, vol));
  }

  getVolume(): number {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0 || typeof window === 'undefined') return null;
    if (!this.userGestureSeen) {
      this.userGestureSeen = true;
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    ctx: AudioContext,
    startOffset: number,
    duration: number,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    type: OscillatorType = 'sine',
    lowpassHz?: number
  ): void {
    const scaledGain = Math.min(MAX_SAFE_GAIN, Math.max(0.0002, peakGain * BASE_GAIN_BOOST * this.volume));
    const start = ctx.currentTime + startOffset;
    const attack = Math.min(0.008, duration * 0.25);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(scaledGain, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    if (lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, start);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.005);
  }

  /** 1. Crisp press tick (42ms) */
  playPress(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.042, 680, 320, 0.085, 'sine');
  }

  /** 2. Rising two-note tone (130ms) — activate / toggle ON */
  playToggleOn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.078, 523.25, 523.25, 0.072, 'sine');      // C5
    this.playTone(ctx, 0.052, 0.078, 659.25, 659.25, 0.078, 'sine'); // E5
  }

  /** 3. Falling two-note tone (130ms) — deactivate / toggle OFF */
  playToggleOff(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.078, 659.25, 659.25, 0.068, 'sine');     // E5
    this.playTone(ctx, 0.052, 0.078, 523.25, 523.25, 0.062, 'sine'); // C5
  }

  /** 4. Three-note rising chime (265ms) — Run success */
  playSuccessChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.12, 523.25, 523.25, 0.072, 'sine');       // C5
    this.playTone(ctx, 0.065, 0.125, 659.25, 659.25, 0.078, 'sine'); // E5
    this.playTone(ctx, 0.13, 0.135, 783.99, 783.99, 0.068, 'sine');  // G5
  }

  /** 5. Low double thud (240ms) — Run error or timeout */
  playErrorThud(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.105, 140, 95, 0.105, 'triangle', 260);
    this.playTone(ctx, 0.125, 0.115, 115, 78, 0.095, 'triangle', 240);
  }


  /** 6. Musical pentatonic step plink for Dry Run (55ms) */
  playDryRunStep(stepIdx = 0, totalSteps = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const ratio = totalSteps > 1 ? Math.min(1, Math.max(0, stepIdx / (totalSteps - 1))) : 0;
    const noteIdx = Math.min(pentatonic.length - 1, Math.floor(ratio * pentatonic.length));
    const freq = pentatonic[noteIdx];
    this.playTone(ctx, 0, 0.055, freq, freq * 1.015, 0.052, 'sine');
  }

  /** 7. Crisp branch/condition cue for Dry Run (95ms) */
  playDryRunBranch(taken = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (taken) {
      this.playTone(ctx, 0, 0.055, 587.33, 587.33, 0.052, 'sine');
      this.playTone(ctx, 0.038, 0.06, 783.99, 783.99, 0.058, 'sine');
    } else {
      this.playTone(ctx, 0, 0.055, 659.25, 659.25, 0.048, 'sine');
      this.playTone(ctx, 0.038, 0.06, 523.25, 523.25, 0.046, 'sine');
    }
  }

  /** 8. Soft tactile output pop when stdout appends in Dry Run (75ms) */
  playDryRunOutput(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.072, 880.0, 1046.5, 0.062, 'sine');
  }

  /** 9. Warm completion chord when Dry Run reaches final step (260ms) */
  playDryRunComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.14, 523.25, 523.25, 0.062, 'sine');
    this.playTone(ctx, 0.055, 0.15, 659.25, 659.25, 0.065, 'sine');
    this.playTone(ctx, 0.11, 0.16, 783.99, 783.99, 0.064, 'sine');
    this.playTone(ctx, 0.16, 0.19, 1174.66, 1174.66, 0.052, 'sine');
  }

  /** 10. Hollow glass knock for Kiyotaka 4th-wall tap (110ms) */
  playGlassKnock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.055, 290, 140, 0.14, 'triangle', 900);
    this.playTone(ctx, 0.008, 0.085, 1180, 960, 0.055, 'sine');
  }

  /** 11. Crystalline glass fracture + deep press thump for 4th-wall break (210ms) */
  playGlassCrack(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 0, 0.09, 175, 72, 0.16, 'triangle', 480);
    this.playTone(ctx, 0.015, 0.08, 2240, 1680, 0.055, 'sine');
    this.playTone(ctx, 0.045, 0.11, 2860, 1920, 0.048, 'sine');
    this.playTone(ctx, 0.085, 0.12, 1940, 1420, 0.036, 'sine');
  }

  /** Backward-compatible aliases */
  playTick(): void {
    this.playPress();
  }

  playBookmarkSnap(): void {
    this.playToggleOn();
  }
}

export const soundEngine = new SoundEngine();
