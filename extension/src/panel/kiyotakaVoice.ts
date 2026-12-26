/// <reference lib="dom" />
import breachAudioUrl from '../assets/voice/kiyotaka-breach.mp3';
import stopAudioUrl from '../assets/voice/kiyotaka-stop.mp3';
import staredownAudioUrl from '../assets/voice/kiyotaka-staredown.mp3';
import talkAudioUrl from '../assets/voice/kiyotaka-talk.mp3';
import headpatAudioUrl from '../assets/voice/kiyotaka-headpat.mp3';
import rawEnvelopes from '../assets/voice/lipsync-envelopes.json';
import { soundEngine } from './soundEngine';

export type KiyotakaVoiceKey = 'breach' | 'stop' | 'staredown' | 'talk' | 'headpat';

export const KIYOTAKA_LINES: Record<KiyotakaVoiceKey, string> = {
  breach: 'Stop. Hands off the keyboard. Your clock just hit zero.',
  stop: 'Checkmate on this session. Step back, review your moves, and reset.',
  staredown: "Time's up. Pushing past the clock won't make your solution cleaner. Take a breath.",
  talk: 'The timer is done. Note where you stalled, lock in the pattern, and move on.',
  headpat: "Don't pat my head. Your timer is already at zero."
};

const VOICE_URLS: Record<KiyotakaVoiceKey, string> = {
  breach: breachAudioUrl,
  stop: stopAudioUrl,
  staredown: staredownAudioUrl,
  talk: talkAudioUrl,
  headpat: headpatAudioUrl
};

interface LipSyncEnvelope {
  durationMs: number;
  fps: number;
  frames: number[];
}

const ENVELOPES = rawEnvelopes as Record<KiyotakaVoiceKey, LipSyncEnvelope>;

export interface LiveVoiceState {
  playing: boolean;
  key: KiyotakaVoiceKey | null;
  mouthOpen: number; // 0..1 calibrated for anime mouth rendering
  progress: number; // 0..1 playback progress for subtitle sync
  elapsedMs: number;
}

/**
 * Zero-delay Web Audio API voice player + frame-accurate 60fps lip-sync engine for Kiyotaka.
 * - Pre-decodes all 5 MP3 clips into AudioBuffers on first user gesture so start latency is < 2ms.
 * - Drives mouth openness from hardware audio clock (`ctx.currentTime - startCtxTime`) with a +20ms
 *   visual anticipation lead blended with live AnalyserNode RMS for crisp, zero-lag syllable sync.
 * - Falls back cleanly to wall-clock envelope playback when audio is muted or in headless tests.
 */
class KiyotakaVoiceEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private timeDomainBuf: Float32Array | null = null;
  private buffers = new Map<KiyotakaVoiceKey, AudioBuffer>();
  private loadingPromises = new Map<KiyotakaVoiceKey, Promise<AudioBuffer | null>>();

  private activeSource: AudioBufferSourceNode | null = null;
  private activeKey: KiyotakaVoiceKey | null = null;
  private activeStartCtxTime = 0;
  private activeStartPerfMs = 0;
  private activeUsingAudioClock = false;
  private activeDurationMs = 0;
  private playToken = 0;
  private gestureBound = false;

  constructor() {
    this.bindPreloadGesture();
  }

  private bindPreloadGesture(): void {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;
    const onGesture = () => {
      this.preloadAll();
    };
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true, once: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true, once: true });
  }

  private ensureAudioGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.25;
      this.gainNode = this.ctx.createGain();
      this.analyser.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);
      this.timeDomainBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async decodeVoice(key: KiyotakaVoiceKey): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(key);
    if (existing) return existing;
    const pending = this.loadingPromises.get(key);
    if (pending) return pending;

    const task = (async () => {
      try {
        const ctx = this.ensureAudioGraph();
        if (!ctx) return null;
        const resp = await fetch(VOICE_URLS[key]);
        if (!resp.ok) return null;
        const arrBuf = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrBuf);
        this.buffers.set(key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(key);
      }
    })();

    this.loadingPromises.set(key, task);
    return task;
  }

  preloadAll(): void {
    (Object.keys(VOICE_URLS) as KiyotakaVoiceKey[]).forEach((k) => {
      void this.decodeVoice(k);
    });
  }

  stop(): void {
    this.playToken += 1;
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }
    this.activeKey = null;
    this.activeUsingAudioClock = false;
    this.activeDurationMs = 0;
  }

  /**
   * Plays Kiyotaka's voice clip immediately (<2ms when pre-decoded) and syncs lip-sync state.
   */
  play(key: KiyotakaVoiceKey): void {
    this.stop();
    const token = this.playToken;
    const env = ENVELOPES[key];
    this.activeKey = key;
    this.activeDurationMs = env?.durationMs ?? 4000;
    this.activeStartPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.activeUsingAudioClock = false;

    if (!soundEngine.isEnabled() || soundEngine.getVolume() <= 0) {
      // Visual-only lip-sync continues via wall-clock envelope when muted
      return;
    }

    const startBuffer = (ctx: AudioContext, buf: AudioBuffer) => {
      if (token !== this.playToken) return;
      if (!this.analyser || !this.gainNode) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      this.gainNode.gain.setValueAtTime(Math.min(1.0, Math.max(0.05, soundEngine.getVolume() * 1.15)), ctx.currentTime);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.analyser);
      src.onended = () => {
        if (token === this.playToken) {
          this.activeSource = null;
          this.activeKey = null;
          this.activeUsingAudioClock = false;
        }
      };
      this.activeSource = src;
      this.activeDurationMs = Math.round(buf.duration * 1000);
      this.activeStartCtxTime = ctx.currentTime;
      this.activeStartPerfMs = performance.now();
      this.activeUsingAudioClock = true;
      src.start(0);
    };

    const ctx = this.ensureAudioGraph();
    if (!ctx) return;
    const cached = this.buffers.get(key);
    if (cached) {
      startBuffer(ctx, cached);
    } else {
      void this.decodeVoice(key).then((buf) => {
        if (buf && this.ctx) {
          startBuffer(this.ctx, buf);
        }
      });
    }
  }

  private sampleEnvelope(key: KiyotakaVoiceKey, elapsedSec: number): number {
    const env = ENVELOPES[key];
    if (!env || env.frames.length === 0) return 0;
    // +20ms visual anticipation lead aligns mouth opening with perceived syllable attack
    const leadSec = elapsedSec + 0.02;
    if (leadSec < 0) return 0;
    const exactFrame = leadSec * env.fps;
    const idx0 = Math.floor(exactFrame);
    if (idx0 >= env.frames.length) return 0;
    const idx1 = Math.min(env.frames.length - 1, idx0 + 1);
    const frac = exactFrame - idx0;
    const v0 = env.frames[idx0] / 99;
    const v1 = env.frames[idx1] / 99;
    return v0 + (v1 - v0) * frac;
  }

  private sampleLiveAnalyserRms(): number {
    if (!this.analyser || !this.timeDomainBuf || !this.activeUsingAudioClock) return 0;
    this.analyser.getFloatTimeDomainData(this.timeDomainBuf);
    let sum = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i++) {
      const s = this.timeDomainBuf[i];
      sum += s * s;
    }
    const rms = Math.sqrt(sum / this.timeDomainBuf.length);
    if (rms < 0.015) return 0;
    return Math.min(1, Math.pow((rms - 0.015) / 0.22, 0.72));
  }

  getLiveState(): LiveVoiceState {
    if (!this.activeKey) {
      return { playing: false, key: null, mouthOpen: 0, progress: 1, elapsedMs: 0 };
    }
    let elapsedSec: number;
    if (this.activeUsingAudioClock && this.ctx && this.ctx.state === 'running') {
      elapsedSec = Math.max(0, this.ctx.currentTime - this.activeStartCtxTime);
    } else {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      elapsedSec = Math.max(0, (nowMs - this.activeStartPerfMs) / 1000);
    }

    const elapsedMs = elapsedSec * 1000;
    if (elapsedMs >= this.activeDurationMs + 80) {
      this.activeKey = null;
      this.activeUsingAudioClock = false;
      return { playing: false, key: null, mouthOpen: 0, progress: 1, elapsedMs };
    }

    const envVal = this.sampleEnvelope(this.activeKey, elapsedSec);
    const liveVal = this.sampleLiveAnalyserRms();
    const mouthOpen = this.activeUsingAudioClock ? Math.min(1, envVal * 0.78 + liveVal * 0.28) : envVal;
    const progress = this.activeDurationMs > 0 ? Math.min(1, elapsedMs / this.activeDurationMs) : 1;

    return {
      playing: true,
      key: this.activeKey,
      mouthOpen,
      progress,
      elapsedMs
    };
  }

  getDurationMs(key: KiyotakaVoiceKey): number {
    return ENVELOPES[key]?.durationMs ?? 4000;
  }
}

export const kiyotakaVoice = new KiyotakaVoiceEngine();
