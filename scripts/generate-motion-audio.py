import math
import os
import wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
DURATION = 16.0
N = int(round(DURATION * SR))

mix = np.zeros((N, 2), dtype=np.float64)
rng = np.random.default_rng(42)


def add_stereo(start_s: float, sig_mono: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    idx = int(round(start_s * SR))
    if idx >= N:
        return
    end = min(N, idx + len(sig_mono))
    seg = sig_mono[: end - idx] * gain
    # Equal-power pan (-1 left .. +1 right)
    angle = (pan + 1.0) * math.pi / 4.0
    mix[idx:end, 0] += seg * math.cos(angle)
    mix[idx:end, 1] += seg * math.sin(angle)


def sub_bass_drop(dur: float = 0.55, f_start: float = 78.0, f_end: float = 52.0) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = f_end + (f_start - f_end) * np.exp(-t / 0.055)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sig = np.sin(phase) + 0.18 * np.sin(2.0 * phase)
    sig = np.tanh(1.45 * sig)
    env = np.minimum(1.0, t / 0.008) * np.exp(-t / 0.22)
    return sig * env


def whoosh(dur: float = 0.34, f_low: float = 280.0, f_high: float = 2200.0) -> np.ndarray:
    n = int(SR * dur)
    noise = rng.standard_normal(n)
    t = np.linspace(0, 1.0, n, endpoint=False)
    env = np.sin(np.pi * t) ** 1.6
    # Dual-band warm + airy whoosh
    sos_low = butter(2, [f_low, 900.0], btype='bandpass', fs=SR, output='sos')
    sos_hi = butter(2, [900.0, f_high], btype='bandpass', fs=SR, output='sos')
    w_low = sosfilt(sos_low, noise) * (1.0 - 0.5 * t)
    w_hi = sosfilt(sos_hi, noise) * np.sin(np.pi * t)
    return (0.7 * w_low + 0.45 * w_hi) * env


def riser(dur: float = 1.4, f0: float = 110.0, f1: float = 440.0) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    frac = t / dur
    freq = f0 * (f1 / f0) ** (frac ** 1.6)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    tone = np.sin(phase) * 0.35 + np.sin(2.0 * phase) * 0.12
    noise = sosfilt(butter(2, [500.0, 2800.0], btype='bandpass', fs=SR, output='sos'), rng.standard_normal(n))
    env = (frac ** 2.2) * np.minimum(1.0, (dur - t) / 0.04)
    return (tone + 0.25 * noise) * env


def matiks_tick(pitch: float = 1850.0) -> np.ndarray:
    dur = 0.024
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    body = np.sin(2.0 * np.pi * (pitch * np.exp(-t / 0.018)) * t) * np.exp(-t / 0.0045)
    click = sosfilt(butter(2, 2600.0, btype='highpass', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t / 0.0025)
    return body * 0.75 + click * 0.4


def bookmark_snap() -> np.ndarray:
    dur = 0.055
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    noise = sosfilt(butter(2, [1800.0, 4200.0], btype='bandpass', fs=SR, output='sos'), rng.standard_normal(n))
    snap = noise * np.exp(-t / 0.006)
    ping = np.sin(2.0 * np.pi * 1318.5 * t) * np.exp(-t / 0.018)
    return snap * 0.65 + ping * 0.55


def success_chime() -> np.ndarray:
    # Upward C5 - E5 - G5 major triad arpeggio
    dur = 0.72
    n = int(SR * dur)
    out = np.zeros(n, dtype=np.float64)
    notes = [(523.25, 0.00, 0.85), (659.25, 0.055, 0.95), (783.99, 0.11, 0.78)]
    for freq, offset, amp in notes:
        i0 = int(offset * SR)
        t = np.linspace(0, dur - offset, n - i0, endpoint=False)
        sig = np.sin(2 * np.pi * freq * t) + 0.2 * np.sin(4 * np.pi * freq * t) + 0.05 * np.sin(6 * np.pi * freq * t)
        env = np.minimum(1.0, t / 0.005) * np.exp(-t / 0.24)
        out[i0:] += sig * env * amp
    return out


# Subtle warm dark-room pulse bed so there is zero dead silence
t_all = np.linspace(0, DURATION, N, endpoint=False)
bed = (np.sin(2 * np.pi * 55.0 * t_all) * 0.025 + np.sin(2 * np.pi * 110.0 * t_all) * 0.012)
bed *= np.minimum(1.0, t_all / 0.4) * np.minimum(1.0, (DURATION - t_all) / 0.6)
add_stereo(0.0, bed, gain=0.8, pan=0.0)

# Scene 1 (0.0 - 1.8s): Opening riser + whip whoosh
add_stereo(0.20, riser(1.45, 90.0, 320.0), gain=0.22, pan=0.0)
add_stereo(1.58, whoosh(0.32), gain=0.55, pan=-0.15)

# Scene 2 (1.8 - 4.4s): 3D Hero Reveal sub-bass drop + Saved dot pulse tick
add_stereo(1.80, sub_bass_drop(0.60, 82.0, 52.0), gain=0.65, pan=0.0)
add_stereo(3.35, matiks_tick(2100.0), gain=0.35, pan=0.25)

# Scene 3 (4.4 - 7.0s): Macro Language dropdown + hover ticks
add_stereo(4.26, whoosh(0.28), gain=0.48, pan=0.15)
add_stereo(4.95, matiks_tick(1750.0), gain=0.52, pan=-0.1)
add_stereo(5.45, matiks_tick(1950.0), gain=0.36, pan=0.05)
add_stereo(5.85, matiks_tick(2150.0), gain=0.36, pan=0.15)
add_stereo(6.35, matiks_tick(1650.0), gain=0.45, pan=0.0)

# Scene 4 (7.0 - 10.4s): Hero Run press -> Exit code 0 chime + ASCII stagger ticks
add_stereo(6.86, whoosh(0.28), gain=0.50, pan=-0.1)
add_stereo(7.65, matiks_tick(1500.0), gain=0.62, pan=0.0)
add_stereo(7.66, sub_bass_drop(0.30, 95.0, 58.0), gain=0.38, pan=0.0)
add_stereo(8.35, success_chime(), gain=0.58, pan=0.05)
for k in range(6):
    add_stereo(8.42 + k * 0.08, matiks_tick(2200.0 + k * 70.0), gain=0.22, pan=-0.2 + k * 0.08)

# Scene 5 (10.4 - 12.8s): Open in Antigravity click + airy sweep
add_stereo(10.26, whoosh(0.28), gain=0.48, pan=0.15)
add_stereo(11.15, matiks_tick(1800.0), gain=0.55, pan=0.1)
add_stereo(11.30, whoosh(0.36, 400.0, 2600.0), gain=0.42, pan=0.25)

# Scene 6 (12.8 - 14.4s): 2-Beat rapid cut (Bookmark snap + Segmented glide)
add_stereo(12.80, bookmark_snap(), gain=0.60, pan=-0.15)
add_stereo(13.60, matiks_tick(2050.0), gain=0.52, pan=0.15)
add_stereo(13.75, riser(0.65, 140.0, 520.0), gain=0.26, pan=0.0)

# Scene 7 (14.4 - 16.0s): Final Logo Sting + glass chime tail
add_stereo(14.42, sub_bass_drop(0.95, 86.0, 48.0), gain=0.72, pan=0.0)
add_stereo(14.52, success_chime(), gain=0.45, pan=0.0)

# Master bus: 28Hz highpass, gentle tanh glue, -1.0 dBFS peak normalize, edge fades
sos_hp = butter(2, 28.0, btype='highpass', fs=SR, output='sos')
mix[:, 0] = sosfilt(sos_hp, mix[:, 0])
mix[:, 1] = sosfilt(sos_hp, mix[:, 1])

mix = np.tanh(mix * 1.15) / np.tanh(1.15)
peak = np.max(np.abs(mix))
if peak > 1e-6:
    mix = mix * (0.891 / peak)

fade_in = int(0.006 * SR)
fade_out = int(0.025 * SR)
mix[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
mix[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]

pcm = (np.clip(mix, -1.0, 1.0) * 32767.0).astype('<i2')
out_wav = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../artifacts/file_generation/ttl=63d/intermediate/yapncode-motion-audio.wav'))
os.makedirs(os.path.dirname(out_wav), exist_ok=True)

with wave.open(out_wav, 'wb') as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())

print(f'Synthesized stereo 48kHz audio track: {out_wav} ({DURATION:.1f}s)')
