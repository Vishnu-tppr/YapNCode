import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KiyotakaLiveRig, type KiyotakaAnimMode } from './KiyotakaLiveRig';
import { soundEngine } from './soundEngine';
import { kiyotakaVoice, KIYOTAKA_LINES, type KiyotakaVoiceKey } from './kiyotakaVoice';

export type FocusClockMode = 'timer' | 'stopwatch';

export interface FocusTimerController {
  mode: FocusClockMode;
  timerPresetSec: number;
  timerSec: number;
  stopwatchSec: number;
  running: boolean;
  laps: number[];
  timeUpOpen: boolean;
  completedLabel: string;
  setMode: (mode: FocusClockMode) => void;
  selectPreset: (sec: number) => void;
  setCustomDuration: (totalSec: number, autoStart?: boolean) => void;
  toggleRunning: () => void;
  reset: () => void;
  addLap: () => void;
  dismissTimeUp: () => void;
  addFiveMin: () => void;
  restartFromTimeUp: () => void;
}

export function formatClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function describePreset(sec: number): string {
  if (sec === 60) return '60s MCQ Complete';
  if (sec === 25 * 60) return '25:00 Focus Complete';
  if (sec < 60) return `${sec}s Timer Complete`;
  if (sec % 60 === 0) return `${sec / 60}m Focus Complete`;
  return `${formatClock(sec)} Timer Complete`;
}

const RANDOM_DIALOGUE_KEYS: readonly KiyotakaVoiceKey[] = ['breach', 'stop', 'staredown', 'talk'];

function pickRandomDialogue(prev: KiyotakaVoiceKey | null): KiyotakaVoiceKey {
  const pool = prev ? RANDOM_DIALOGUE_KEYS.filter((k) => k !== prev) : RANDOM_DIALOGUE_KEYS;
  return pool[Math.floor(Math.random() * pool.length)] ?? 'breach';
}

export function useFocusTimer(): FocusTimerController {
  const [mode, setModeState] = useState<FocusClockMode>('timer');
  const [timerPresetSec, setTimerPresetSec] = useState<number>(25 * 60);
  const [timerSec, setTimerSec] = useState<number>(25 * 60);
  const [stopwatchSec, setStopwatchSec] = useState<number>(0);
  const [running, setRunning] = useState<boolean>(false);
  const [laps, setLaps] = useState<number[]>([]);
  const [timeUpOpen, setTimeUpOpen] = useState<boolean>(false);
  const [completedLabel, setCompletedLabel] = useState<string>('25:00 Focus Complete');

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (mode === 'timer') {
        setTimerSec((prev) => (prev <= 1 ? 0 : prev - 1));
      } else {
        setStopwatchSec((prev) => prev + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode]);

  useEffect(() => {
    if (mode === 'timer' && running && timerSec === 0) {
      setRunning(false);
      setCompletedLabel(describePreset(timerPresetSec));
      setTimeUpOpen(true);
    }
  }, [mode, running, timerSec, timerPresetSec]);

  const setMode = useCallback((next: FocusClockMode) => {
    soundEngine.playTick();
    setRunning(false);
    setModeState(next);
  }, []);

  const selectPreset = useCallback((sec: number) => {
    const safe = Math.max(1, Math.min(59999, Math.floor(sec)));
    soundEngine.playTick();
    setRunning(false);
    setModeState('timer');
    setTimerPresetSec(safe);
    setTimerSec(safe);
    setTimeUpOpen(false);
  }, []);

  const setCustomDuration = useCallback((totalSec: number, autoStart = false) => {
    const safe = Math.max(1, Math.min(59999, Math.floor(totalSec)));
    soundEngine.playTick();
    kiyotakaVoice.preloadAll();
    setModeState('timer');
    setTimerPresetSec(safe);
    setTimerSec(safe);
    setTimeUpOpen(false);
    setRunning(autoStart);
  }, []);

  const toggleRunning = useCallback(() => {
    soundEngine.playTick();
    kiyotakaVoice.preloadAll();
    setTimeUpOpen(false);
    if (mode === 'timer' && !running && timerSec === 0) {
      setTimerSec(timerPresetSec);
    }
    setRunning((prev) => !prev);
  }, [mode, running, timerSec, timerPresetSec]);

  const reset = useCallback(() => {
    soundEngine.playTick();
    setRunning(false);
    setTimeUpOpen(false);
    if (mode === 'timer') {
      setTimerSec(timerPresetSec);
    } else {
      setStopwatchSec(0);
      setLaps([]);
    }
  }, [mode, timerPresetSec]);

  const addLap = useCallback(() => {
    if (mode !== 'stopwatch') return;
    soundEngine.playTick();
    setLaps((prev) => [stopwatchSec, ...prev].slice(0, 12));
  }, [mode, stopwatchSec]);

  const dismissTimeUp = useCallback(() => {
    kiyotakaVoice.stop();
    soundEngine.playTick();
    setTimeUpOpen(false);
  }, []);

  const addFiveMin = useCallback(() => {
    kiyotakaVoice.stop();
    soundEngine.playTick();
    setModeState('timer');
    setTimerPresetSec(5 * 60);
    setTimerSec(5 * 60);
    setTimeUpOpen(false);
    setRunning(true);
  }, []);

  const restartFromTimeUp = useCallback(() => {
    kiyotakaVoice.stop();
    soundEngine.playTick();
    setModeState('timer');
    setTimerSec(timerPresetSec);
    setTimeUpOpen(false);
    setRunning(true);
  }, [timerPresetSec]);

  return {
    mode,
    timerPresetSec,
    timerSec,
    stopwatchSec,
    running,
    laps,
    timeUpOpen,
    completedLabel,
    setMode,
    selectPreset,
    setCustomDuration,
    toggleRunning,
    reset,
    addLap,
    dismissTimeUp,
    addFiveMin,
    restartFromTimeUp
  };
}

const TimerClockIcon: React.FC<{ mode: FocusClockMode }> = ({ mode }) =>
  mode === 'timer' ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="ca-timer-svg">
      <circle cx="12" cy="13" r="8" stroke="#f59e0b" strokeWidth="2.1" />
      <path d="M12 9v4.2l2.8 1.8" stroke="#fbbf24" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 3h5" stroke="#a78bfa" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M18.2 6.8l1.6-1.6" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="ca-timer-svg">
      <circle cx="12" cy="13" r="8" stroke="#38bdf8" strokeWidth="2.1" />
      <path d="M12 13l3.4-3.4" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="13" r="1.4" fill="#34d399" />
      <path d="M9.5 3h5" stroke="#38bdf8" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );

const PRESETS: Array<{ label: string; sec: number }> = [
  { label: '60s', sec: 60 },
  { label: '5m', sec: 5 * 60 },
  { label: '15m', sec: 15 * 60 },
  { label: '25m', sec: 25 * 60 },
  { label: '45m', sec: 45 * 60 }
];

export const FooterTimerWidget: React.FC<{ timer: FocusTimerController }> = ({ timer }) => {
  const [open, setOpen] = useState(false);
  const [customMin, setCustomMin] = useState('25');
  const [customSec, setCustomSec] = useState('0');
  const [customDirty, setCustomDirty] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Sync inputs ONLY when popover opens (never overwrites while user is typing!)
  useEffect(() => {
    if (!open) return;
    const mins = Math.floor(timer.timerPresetSec / 60);
    const secs = timer.timerPresetSec % 60;
    setCustomMin(String(mins));
    setCustomSec(String(secs));
    setCustomDirty(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeDisplaySec = timer.mode === 'timer' ? timer.timerSec : timer.stopwatchSec;
  const isUrgent = timer.mode === 'timer' && timer.running && timer.timerSec > 0 && timer.timerSec <= 10;

  const parseCustomTotal = (): number => {
    const m = Math.max(0, parseInt(customMin.trim() || '0', 10) || 0);
    const s = Math.max(0, parseInt(customSec.trim() || '0', 10) || 0);
    return m * 60 + s;
  };

  const applyCustom = (e?: React.FormEvent, autoStart = false) => {
    if (e) e.preventDefault();
    const total = parseCustomTotal();
    if (total <= 0) return;
    timer.setCustomDuration(total, autoStart);
    setCustomMin(String(Math.floor(total / 60)));
    setCustomSec(String(total % 60));
    setCustomDirty(false);
  };

  const handlePresetClick = (sec: number) => {
    timer.selectPreset(sec);
    setCustomMin(String(Math.floor(sec / 60)));
    setCustomSec(String(sec % 60));
    setCustomDirty(false);
  };

  const handleTimerStartPause = () => {
    if (!timer.running && customDirty) {
      const total = parseCustomTotal();
      if (total > 0) {
        applyCustom(undefined, true);
        return;
      }
    }
    timer.toggleRunning();
  };

  return (
    <div className="ca-timer-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`ca-pill ca-timer-pill ${timer.running ? 'running' : ''} ${isUrgent ? 'urgent' : ''} ${open ? 'open' : ''}`}
        data-testid="footer-timer-pill"
        onClick={() => {
          soundEngine.playTick();
          setOpen((v) => !v);
        }}
        title={
          timer.running
            ? `${timer.mode === 'timer' ? 'Focus Timer' : 'Stopwatch'} running (${formatClock(activeDisplaySec)}) — click to customize or pause`
            : 'Focus Timer & Stopwatch — click to start or customize'
        }
      >
        <TimerClockIcon mode={timer.mode} />
        <span className="ca-timer-pill-time">{formatClock(activeDisplaySec)}</span>
        {timer.running && <span className={`ca-timer-live-dot ${isUrgent ? 'urgent' : ''}`} />}
      </button>

      {open && (
        <div className="ca-timer-popover" data-testid="timer-popover" role="dialog" aria-label="Focus Timer and Stopwatch">
          <div className="ca-timer-pop-head">
            <div className="ca-timer-mode-seg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={timer.mode === 'timer'}
                className={`ca-timer-mode-btn ${timer.mode === 'timer' ? 'active' : ''}`}
                onClick={() => timer.setMode('timer')}
              >
                Timer
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={timer.mode === 'stopwatch'}
                className={`ca-timer-mode-btn ${timer.mode === 'stopwatch' ? 'active' : ''}`}
                onClick={() => timer.setMode('stopwatch')}
              >
                Stopwatch
              </button>
            </div>
            <span className={`ca-timer-state-tag ${timer.running ? 'live' : ''}`}>
              {timer.running ? 'Running' : 'Ready'}
            </span>
          </div>

          <div className={`ca-timer-pop-clock ${isUrgent ? 'urgent' : ''}`}>
            {formatClock(activeDisplaySec)}
          </div>

          {timer.mode === 'timer' ? (
            <>
              <div className="ca-timer-presets">
                {PRESETS.map((p) => (
                  <button
                    key={p.sec}
                    type="button"
                    className={`ca-timer-preset-chip ${!customDirty && timer.timerPresetSec === p.sec ? 'active' : ''}`}
                    onClick={() => handlePresetClick(p.sec)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <form className="ca-timer-custom-row" noValidate onSubmit={(e) => applyCustom(e, false)}>
                <label className="ca-timer-num-field">
                  <span>Min</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    placeholder="0"
                    data-testid="timer-custom-min"
                    value={customMin}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setCustomMin(e.target.value.replace(/\D/g, ''));
                      setCustomDirty(true);
                    }}
                  />
                </label>
                <span className="ca-timer-colon">:</span>
                <label className="ca-timer-num-field">
                  <span>Sec</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    placeholder="0"
                    data-testid="timer-custom-sec"
                    value={customSec}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setCustomSec(e.target.value.replace(/\D/g, ''));
                      setCustomDirty(true);
                    }}
                  />
                </label>
                <button type="submit" className="ca-pill ca-mini-btn ca-timer-set-btn" data-testid="timer-custom-set">
                  Set
                </button>
              </form>

              <div className="ca-timer-actions">
                <button
                  type="button"
                  className="ca-pill ca-pill-run ca-timer-primary-btn"
                  data-testid="timer-start-pause"
                  onClick={handleTimerStartPause}
                >
                  {timer.running ? 'Pause' : 'Start'}
                </button>
                <button type="button" className="ca-pill ca-mini-btn" onClick={timer.reset}>
                  Reset
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="ca-timer-actions">
                <button
                  type="button"
                  className="ca-pill ca-pill-run ca-timer-primary-btn"
                  data-testid="stopwatch-start-pause"
                  onClick={timer.toggleRunning}
                >
                  {timer.running ? 'Pause' : 'Start'}
                </button>
                <button
                  type="button"
                  className="ca-pill ca-mini-btn"
                  disabled={!timer.running && timer.stopwatchSec === 0}
                  onClick={timer.addLap}
                >
                  Lap
                </button>
                <button type="button" className="ca-pill ca-mini-btn" onClick={timer.reset}>
                  Reset
                </button>
              </div>

              {timer.laps.length > 0 && (
                <div className="ca-timer-laps">
                  {timer.laps.map((lapSec, idx) => {
                    const lapNum = timer.laps.length - idx;
                    const prevLap = timer.laps[idx + 1] ?? 0;
                    const delta = Math.max(0, lapSec - prevLap);
                    return (
                      <div key={`${lapNum}-${lapSec}`} className="ca-timer-lap-row">
                        <span>Lap {lapNum}</span>
                        <span className="ca-timer-lap-delta">+{formatClock(delta)}</span>
                        <span className="ca-timer-lap-total">{formatClock(lapSec)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export const KiyotakaTimeUpModal: React.FC<{ timer: FocusTimerController }> = ({ timer }) => {
  const [animMode, setAnimMode] = useState<KiyotakaAnimMode>('breach');
  const [voiceKey, setVoiceKey] = useState<KiyotakaVoiceKey>('breach');
  const [playSeed, setPlaySeed] = useState<number>(0);
  const [phaseLabel, setPhaseLabel] = useState<string>('KNOCK · KNOCK');
  const [shakeKind, setShakeKind] = useState<'none' | 'knock' | 'crack'>('none');
  const [cracked, setCracked] = useState<boolean>(false);
  const [typedLen, setTypedLen] = useState<number>(0);
  const [voiceActive, setVoiceActive] = useState<boolean>(false);
  const lastVoiceRef = useRef<KiyotakaVoiceKey | null>(null);
  const roundVoiceRef = useRef<KiyotakaVoiceKey>('breach');

  const fullLine = KIYOTAKA_LINES[voiceKey];

  useEffect(() => {
    if (!timer.timeUpOpen) {
      kiyotakaVoice.stop();
      setVoiceActive(false);
      return;
    }
    // Always run the full Knock -> Crack -> STOP animation start-to-end; randomize only the spoken & displayed dialogue
    const nextVoice = pickRandomDialogue(lastVoiceRef.current);
    lastVoiceRef.current = nextVoice;
    roundVoiceRef.current = nextVoice;
    setAnimMode('breach');
    setVoiceKey(nextVoice);
    setPlaySeed((s) => s + 1);
    setCracked(false);
    setShakeKind('none');
    setTypedLen(0);
    setVoiceActive(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') timer.dismissTimeUp();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      kiyotakaVoice.stop();
    };
  }, [timer.timeUpOpen, timer.dismissTimeUp]);

  // Sync subtitle reveal smoothly to the live audio clock once Kiyotaka starts speaking
  useEffect(() => {
    if (!timer.timeUpOpen) return;
    if (!voiceActive) {
      setTypedLen(0);
      return;
    }
    const id = window.setInterval(() => {
      const live = kiyotakaVoice.getLiveState();
      if (live.playing && live.key === voiceKey) {
        const target = Math.min(fullLine.length, Math.max(1, Math.ceil(live.progress * fullLine.length * 1.06)));
        setTypedLen((prev) => (target > prev ? target : prev));
      } else {
        setTypedLen(fullLine.length);
        window.clearInterval(id);
      }
    }, 32);
    return () => window.clearInterval(id);
  }, [timer.timeUpOpen, voiceActive, voiceKey, fullLine, playSeed]);

  const handlePhaseChange = useCallback((label: string, shake: 'none' | 'knock' | 'crack', isCracked: boolean) => {
    setPhaseLabel(label);
    setShakeKind(shake);
    setCracked(isCracked);
  }, []);

  const handleVoiceCue = useCallback(() => {
    const key = roundVoiceRef.current;
    setVoiceKey(key);
    setTypedLen(0);
    setVoiceActive(true);
    kiyotakaVoice.play(key);
  }, []);

  const handlePoke = useCallback((zone: 'head' | 'glass') => {
    if (zone === 'head') {
      setVoiceKey('headpat');
      setTypedLen(0);
      setVoiceActive(true);
      setPhaseLabel('HEAD PAT · JIGGLE');
      kiyotakaVoice.play('headpat');
      return;
    }
    kiyotakaVoice.stop();
    const nextVoice = pickRandomDialogue(lastVoiceRef.current);
    lastVoiceRef.current = nextVoice;
    roundVoiceRef.current = nextVoice;
    setAnimMode('breach');
    setVoiceKey(nextVoice);
    setTypedLen(0);
    setVoiceActive(false);
    setPlaySeed((s) => s + 1);
  }, []);

  if (!timer.timeUpOpen) return null;

  const isTalking = voiceActive && typedLen < fullLine.length;

  return (
    <div
      className={`ca-timeup-backdrop ${cracked ? 'cracked' : ''}`}
      data-testid="kiyotaka-timeup-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ca-timeup-title"
    >
      {cracked && (
        <svg
          className="ca-glass-crack-svg"
          viewBox="0 0 600 600"
          fill="none"
          aria-hidden="true"
          data-testid="kiyotaka-glass-crack"
        >
          <g stroke="rgba(226, 232, 240, 0.34)" strokeWidth="1.25" strokeLinecap="round">
            <path d="M300 220 L248 164 L182 146 L112 108" />
            <path d="M248 164 L224 102" />
            <path d="M300 220 L358 158 L428 134 L504 88" />
            <path d="M358 158 L392 96" />
            <path d="M300 220 L212 248 L138 292 L62 318" />
            <path d="M300 220 L394 242 L474 282 L548 310" />
            <path d="M300 220 L282 296 L252 368" />
            <path d="M300 220 L330 288 L374 356" />
          </g>
        </svg>
      )}

      <div className={`ca-timeup-card ca-timeup-card--4thwall ${shakeKind !== 'none' ? `shake-${shakeKind}` : ''}`}>
        <KiyotakaLiveRig
          mode={animMode}
          playSeed={playSeed}
          isTalking={isTalking}
          onPhaseChange={handlePhaseChange}
          onPoke={handlePoke}
          onVoiceCue={handleVoiceCue}
        />

        <div className="ca-timeup-badge">{phaseLabel}</div>
        <h2 id="ca-timeup-title" className="ca-timeup-title">
          Time&apos;s Up
        </h2>
        <div className="ca-timeup-session">{timer.completedLabel}</div>
        <p className="ca-timeup-quote">&ldquo;{fullLine.slice(0, typedLen)}&rdquo;</p>

        <div className="ca-timeup-actions">
          <button type="button" className="ca-pill" onClick={timer.addFiveMin}>
            +5 min
          </button>
          <button type="button" className="ca-pill" onClick={timer.restartFromTimeUp}>
            Restart
          </button>
          <button
            type="button"
            className="ca-pill ca-pill-run"
            data-testid="timeup-dismiss"
            onClick={timer.dismissTimeUp}
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
