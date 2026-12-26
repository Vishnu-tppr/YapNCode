import React, { useEffect, useRef } from 'react';
import kiyotakaStripImg from '../assets/kiyotaka-4thwall-strip.webp';
import kiyotakaExprImg from '../assets/kiyotaka-expr-strip.webp';
import { soundEngine } from './soundEngine';
import { kiyotakaVoice, type KiyotakaVoiceKey } from './kiyotakaVoice';

export type KiyotakaAnimMode = 'breach' | 'stop' | 'staredown' | 'talk';

interface GlassShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  gold: boolean;
}

interface TapRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  color: string;
}

interface Spring1D {
  val: number;
  vel: number;
  k: number; // stiffness
  c: number; // damping
}

function stepSpring(s: Spring1D, target: number, dt: number): number {
  const force = -s.k * (s.val - target) - s.c * s.vel;
  s.vel += force * dt;
  s.val += s.vel * dt;
  return s.val;
}

interface KiyotakaLiveRigProps {
  mode: KiyotakaAnimMode;
  playSeed: number;
  isTalking: boolean;
  onPhaseChange?: (label: string, shake: 'none' | 'knock' | 'crack', cracked: boolean) => void;
  onPoke?: (zone: 'head' | 'glass') => void;
  onVoiceCue?: (voiceKey: KiyotakaVoiceKey) => void;
}

const FRAME_W = 360;
const FRAME_H = 360;

// Exact measured eye centers (L, R) in 360x360 sprite space per pose (0..5) for universal anime blinking
const POSE_EYES: ReadonlyArray<{ lx: number; ly: number; rx: number; ry: number; w: number; h: number }> = [
  { lx: 148, ly: 151, rx: 224, ry: 150, w: 36, h: 24 }, // 0: approach
  { lx: 184, ly: 162, rx: 248, ry: 166, w: 34, h: 24 }, // 1: palm on glass
  { lx: 178, ly: 161, rx: 249, ry: 165, w: 35, h: 24 }, // 2: knock
  { lx: 142, ly: 162, rx: 220, ry: 162, w: 36, h: 24 }, // 3: both hands breach
  { lx: 148, ly: 149, rx: 223, ry: 150, w: 36, h: 24 }, // 4: STOP + chess king
  { lx: 151, ly: 155, rx: 227, ry: 155, w: 36, h: 24 }  // 5: ledge staredown
];
// Exact measured mouth centers & surrounding skin tone in 360x360 sprite space per pose (0..5) for universal lip-sync
const POSE_MOUTHS: ReadonlyArray<{ mx: number; my: number; mw: number; skin: string }> = [
  { mx: 186, my: 191, mw: 18, skin: '#fce2c2' }, // 0: approach
  { mx: 216, my: 208, mw: 18, skin: '#fce3c5' }, // 1: palm on glass
  { mx: 213, my: 207, mw: 18, skin: '#fce2c3' }, // 2: knock
  { mx: 180, my: 204, mw: 18, skin: '#fce2c4' }, // 3: both hands breach
  { mx: 185, my: 190, mw: 18, skin: '#fde1c4' }, // 4: STOP + chess king
  { mx: 188, my: 197, mw: 18, skin: '#fce2c4' }  // 5: ledge staredown
];


// Fracture rays radiating from the 4th-wall glass impact point (normalized 0..1)
const CRACK_RAYS: Array<Array<[number, number]>> = [
  [[0.50, 0.56], [0.38, 0.42], [0.22, 0.34], [0.06, 0.22]],
  [[0.38, 0.42], [0.33, 0.25]],
  [[0.50, 0.56], [0.64, 0.40], [0.80, 0.31], [0.95, 0.18]],
  [[0.64, 0.40], [0.72, 0.22]],
  [[0.50, 0.56], [0.31, 0.62], [0.14, 0.74], [0.03, 0.82]],
  [[0.50, 0.56], [0.69, 0.60], [0.86, 0.72], [0.97, 0.80]],
  [[0.50, 0.56], [0.46, 0.76], [0.40, 0.94]],
  [[0.50, 0.56], [0.56, 0.75], [0.64, 0.93]]
];

export const KiyotakaLiveRig: React.FC<KiyotakaLiveRigProps> = ({
  mode,
  playSeed,
  isTalking,
  onPhaseChange,
  onPoke,
  onVoiceCue
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stripRef = useRef<HTMLImageElement | null>(null);
  const exprRef = useRef<HTMLImageElement | null>(null);
  const mouseRef = useRef<{ tx: number; ty: number; prevTx: number; prevTy: number; velX: number; velY: number }>({
    tx: 0,
    ty: 0,
    prevTx: 0,
    prevTy: 0,
    velX: 0,
    velY: 0
  });
  const talkingRef = useRef<boolean>(isTalking);
  const modeRef = useRef<KiyotakaAnimMode>(mode);
  const onPhaseRef = useRef(onPhaseChange);
  const onVoiceCueRef = useRef(onVoiceCue);
  const impulseRef = useRef<{ headY: number; headRot: number; hairX: number; bodySquash: number; forceBlinkMs: number }>({
    headY: 0,
    headRot: 0,
    hairX: 0,
    bodySquash: 0,
    forceBlinkMs: 0
  });

  useEffect(() => {
    talkingRef.current = isTalking;
  }, [isTalking]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    onPhaseRef.current = onPhaseChange;
  }, [onPhaseChange]);

  useEffect(() => {
    onVoiceCueRef.current = onVoiceCue;
  }, [onVoiceCue]);

  // Preload both Nano Banana WebP sprite strips
  useEffect(() => {
    const s = new Image();
    s.src = kiyotakaStripImg;
    stripRef.current = s;

    const e = new Image();
    e.src = kiyotakaExprImg;
    exprRef.current = e;
  }, []);

  // Track pointer position & velocity for Live2D-style gaze + cursor-wake jiggle physics
  useEffect(() => {
    const onMove = (ev: MouseEvent) => {
      const ntx = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const nty = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      mouseRef.current.velX = Math.max(-1.5, Math.min(1.5, (ntx - mouseRef.current.prevTx) * 18));
      mouseRef.current.velY = Math.max(-1.5, Math.min(1.5, (nty - mouseRef.current.prevTy) * 18));
      mouseRef.current.prevTx = ntx;
      mouseRef.current.prevTy = nty;
      mouseRef.current.tx = ntx;
      mouseRef.current.ty = nty;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // 60fps Spring-Damper Jiggle Physics + Multi-Zone Head/Body/Hair Rig + Universal Eye Blinks
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const CW = 280;
    const CH = 260;
    canvas.width = CW * dpr;
    canvas.height = CH * dpr;

    // Live2D / Ark-Pets style coupled spring-damper chains:
    const bodyX: Spring1D = { val: 0, vel: 0, k: 95, c: 11 };
    const bodySquash: Spring1D = { val: 0, vel: 0, k: 170, c: 12 };
    const headX: Spring1D = { val: 0, vel: 0, k: 135, c: 12.5 };
    const headY: Spring1D = { val: 0, vel: 0, k: 145, c: 12 };
    const headRot: Spring1D = { val: 0, vel: 0, k: 125, c: 11.5 };
    // Secondary hair/bangs jiggle spring (looser k, lower damping -> organic anime hair follow-through!)
    const hairSwayX: Spring1D = { val: 0, vel: 0, k: 82, c: 6.8 };
    const hairBounceY: Spring1D = { val: 0, vel: 0, k: 96, c: 7.4 };

    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let nextBlinkMs = startMs + 1600;
    let blinkEndMs = 0;
    let crackProgress = mode === 'breach' ? 0 : 0.9;
    let smoothMouth = 0;
    let shards: GlassShard[] = [];
    let ripples: TapRipple[] = [];
    const fired = new Set<string>();

    const spawnRipple = (x: number, y: number, color = 'rgba(251, 191, 36, 0.9)') => {
      ripples.push({ x, y, age: 0, maxAge: 0.52, color });
    };

    const spawnShards = (cx: number, cy: number, count = 26) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const spd = 75 + Math.random() * 195;
        shards.push({
          x: cx + (Math.random() - 0.5) * 18,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 55,
          size: 2.5 + Math.random() * 5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          alpha: 0.95,
          gold: i % 4 === 0
        });
      }
    };

    const emitOnce = (key: string, fn: () => void) => {
      if (fired.has(key)) return;
      fired.add(key);
      fn();
    };

    // Draw natural anime upper-eyelid blink over any pose using measured per-pose eye coordinates
    const drawUniversalEyelids = (poseIdx: number, blinkT: number, spriteSize: number) => {
      if (blinkT <= 0.04) return;
      const eyes = POSE_EYES[poseIdx] ?? POSE_EYES[0];
      const sc = spriteSize / FRAME_W;
      const ox = -spriteSize / 2;
      const oy = -spriteSize;

      const drawOneEye = (cx0: number, cy0: number, w0: number, h0: number) => {
        const cx = ox + cx0 * sc;
        const cy = oy + cy0 * sc;
        const rx = (w0 * sc) * 0.54;
        const ry = (h0 * sc) * 0.52;
        const lidDrop = ry * 1.95 * blinkT;

        ctx.save();
        // Clip softly to eye ellipse so eyelid covers only the eye opening seamlessly
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 1.06, ry * 1.15, 0, 0, Math.PI * 2);
        ctx.clip();

        // Warm anime skin eyelid descending from top
        ctx.fillStyle = '#fce5d2';
        ctx.fillRect(cx - rx * 1.2, cy - ry * 1.3, rx * 2.4, lidDrop + 1.5);

        // Crisp dark-brown anime eyelash curve at the bottom edge of the eyelid
        const lashY = cy - ry * 1.3 + lidDrop;
        ctx.beginPath();
        ctx.moveTo(cx - rx * 0.95, lashY - 1.2 * (1 - blinkT));
        ctx.quadraticCurveTo(cx, lashY + 2.4 * blinkT, cx + rx * 0.95, lashY - 1.0 * (1 - blinkT));
        ctx.strokeStyle = '#382117';
        ctx.lineWidth = Math.max(1.6, 2.2 * sc);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      };

      drawOneEye(eyes.lx, eyes.ly, eyes.w, eyes.h);
      drawOneEye(eyes.rx, eyes.ry, eyes.w, eyes.h);
    };
    // Draw authentic Ayanokoji deadpan anime speaking mouth (matched 1:1 to Nano Banana expr3:
    // shallow curved upper lip, flat calm lower lip, muted rose interior + soft upper shadow, zero cartoon teeth/U-smile)
    const drawUniversalMouth = (poseIdx: number, mouthOpen: number, spriteSize: number) => {
      if (mouthOpen <= 0.055) return;
      const m = POSE_MOUTHS[poseIdx] ?? POSE_MOUTHS[0];
      const sc = spriteSize / FRAME_W;
      const ox = -spriteSize / 2;
      const oy = -spriteSize;
      const cx = ox + m.mx * sc;
      const cy = oy + m.my * sc;
      const baseW = m.mw * sc;

      // Softly mask the static two-dash closed line with the pose's exact sampled skin tone
      ctx.save();
      ctx.fillStyle = m.skin;
      ctx.beginPath();
      ctx.ellipse(cx, cy, baseW * 0.76, Math.max(2.4, 4.2 * sc), 0, 0, Math.PI * 2);
      ctx.fill();

      // Ayanokoji's restrained deadpan mouth proportions (matches expr3: ~18px wide x 2..7.5px tall in 360px space)
      const clamped = Math.min(1, mouthOpen);
      const rx = baseW * (0.44 + 0.14 * clamped);
      const topH = (1.1 + 3.4 * clamped) * sc;
      const botH = (0.7 + 2.4 * clamped) * sc;
      const my = cy + 0.6 * sc;

      // Silhouette: gentle upward arch on upper lip, calm flat-straight lower lip (never a smiley U)
      ctx.beginPath();
      ctx.moveTo(cx - rx, my + botH * 0.15);
      ctx.bezierCurveTo(
        cx - rx * 0.72, my - topH * 1.15,
        cx + rx * 0.72, my - topH * 1.15,
        cx + rx, my + botH * 0.15
      );
      ctx.bezierCurveTo(
        cx + rx * 0.88, my + botH * 1.05,
        cx - rx * 0.88, my + botH * 1.05,
        cx - rx, my + botH * 0.15
      );
      ctx.closePath();

      // Soft muted dusty-rose interior (sampled directly from Kiyotaka expr3)
      ctx.fillStyle = '#d1928c';
      ctx.fill();

      // Subtle upper-lip inner shadow band (gives authentic anime cel depth without cartoon tongue)
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#8f5a55';
      ctx.beginPath();
      ctx.ellipse(cx, my - topH * 0.75, rx * 1.15, Math.max(1.2, (topH + botH) * 0.56), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp dark-brown upper lip arch (stronger) + softer muted lower lip line (just like expr3!)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(cx - rx, my + botH * 0.15);
      ctx.bezierCurveTo(
        cx - rx * 0.72, my - topH * 1.15,
        cx + rx * 0.72, my - topH * 1.15,
        cx + rx, my + botH * 0.15
      );
      ctx.strokeStyle = '#52352c';
      ctx.lineWidth = Math.max(1.15, 1.55 * sc);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.86, my + botH * 0.42);
      ctx.quadraticCurveTo(cx, my + botH * 1.12, cx + rx * 0.86, my + botH * 0.42);
      ctx.strokeStyle = '#8f6a5c';
      ctx.lineWidth = Math.max(0.85, 1.15 * sc);
      ctx.stroke();

      ctx.restore();
    };


    const render = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - prevMs) / 1000));
      prevMs = now;
      const elapsed = (now - startMs) / 1000;
      const curMode = modeRef.current;

      // Consume any interactive poke / head-pat impulses into the spring-damper rig
      if (impulseRef.current.headY !== 0 || impulseRef.current.headRot !== 0 || impulseRef.current.hairX !== 0 || impulseRef.current.bodySquash !== 0) {
        headY.vel += impulseRef.current.headY;
        headRot.vel += impulseRef.current.headRot;
        hairSwayX.vel += impulseRef.current.hairX;
        hairBounceY.vel += impulseRef.current.headY * 0.85;
        bodySquash.vel += impulseRef.current.bodySquash;
        if (impulseRef.current.forceBlinkMs > 0) {
          blinkEndMs = now + impulseRef.current.forceBlinkMs;
          nextBlinkMs = now;
        }
        impulseRef.current = { headY: 0, headRot: 0, hairX: 0, bodySquash: 0, forceBlinkMs: 0 };
      }

      // Decay cursor velocity gently
      mouseRef.current.velX *= 0.88;
      mouseRef.current.velY *= 0.88;

      // Active pose + choreography beats (feeding real physical impulses into springs!)
      let useExprSheet = false;
      let frameIdx = 0;
      let lungeScale = 1;
      let lungeY = 0;

      if (curMode === 'breach') {
        if (elapsed < 0.18) {
          frameIdx = 0;
          const p = elapsed / 0.18;
          lungeScale = 0.94 + 0.06 * p;
          lungeY = (1 - p) * 10;
          emitOnce('b0', () => onPhaseRef.current?.('APPROACHING GLASS', 'none', false));
        } else if (elapsed < 0.44) {
          frameIdx = 2;
          const p = (elapsed - 0.18) / 0.26;
          const impact = Math.sin(Math.min(1, p * 2.4) * Math.PI);
          lungeScale = 1 + 0.08 * impact;
          lungeY = -4 * impact;
          emitOnce('b1', () => {
            headY.vel += 65;
            headRot.vel -= 0.75;
            hairSwayX.vel += 55;
            bodySquash.vel += 0.55;
            spawnRipple(CW * 0.37, CH * 0.56);
            soundEngine.playGlassKnock();
            onPhaseRef.current?.('KNOCK · KNOCK', 'knock', false);
          });
        } else if (elapsed < 0.56) {
          frameIdx = 0;
          lungeScale = 0.985;
          emitOnce('b1b', () => onPhaseRef.current?.('KNOCK · KNOCK', 'none', false));
        } else if (elapsed < 0.84) {
          frameIdx = 2;
          const p = (elapsed - 0.56) / 0.28;
          const impact = Math.sin(Math.min(1, p * 2.4) * Math.PI);
          lungeScale = 1 + 0.095 * impact;
          lungeY = -5 * impact;
          emitOnce('b2', () => {
            headY.vel += 82;
            headRot.vel += 0.85;
            hairSwayX.vel -= 68;
            bodySquash.vel += 0.68;
            spawnRipple(CW * 0.37, CH * 0.56);
            soundEngine.playGlassKnock();
            onPhaseRef.current?.('KNOCK · KNOCK', 'knock', false);
          });
        } else if (elapsed < 1.02) {
          frameIdx = 1;
          const p = Math.min(1, (elapsed - 0.84) / 0.18);
          lungeScale = 1.0 + 0.055 * p;
          lungeY = -3 * p;
          emitOnce('b3', () => {
            headY.vel -= 38;
            spawnRipple(CW * 0.36, CH * 0.52, 'rgba(147, 197, 253, 0.85)');
            onPhaseRef.current?.('PRESSING 4TH WALL', 'none', false);
          });
        } else if (elapsed < 2.65) {
          frameIdx = 3;
          const p = Math.min(1, (elapsed - 1.02) / 0.22);
          const settle = Math.max(0, 1 - (elapsed - 1.02) / 0.55);
          lungeScale = 1.04 + 0.09 * Math.sin(p * Math.PI) + 0.02 * settle;
          lungeY = -6 * p;
          crackProgress = Math.min(1, (elapsed - 1.02) / 0.22);
          emitOnce('b4', () => {
            headY.vel += 115;
            hairSwayX.vel += 95;
            hairBounceY.vel += 110;
            bodySquash.vel += 0.95;
            spawnRipple(CW * 0.30, CH * 0.62, 'rgba(251, 191, 36, 0.95)');
            spawnRipple(CW * 0.70, CH * 0.62, 'rgba(251, 191, 36, 0.95)');
            spawnShards(CW * 0.5, CH * 0.55, 28);
            soundEngine.playGlassCrack();
            onVoiceCueRef.current?.('breach');
            onPhaseRef.current?.('4TH WALL BREACHED', 'crack', true);
          });
        } else if (elapsed < 5.5) {
          frameIdx = 4;
          crackProgress = 1;
          const p = Math.min(1, (elapsed - 2.65) / 0.24);
          lungeScale = 1.03 - 0.03 * p;
          emitOnce('b5', () => {
            headRot.vel -= 0.45;
            hairSwayX.vel -= 45;
            onPhaseRef.current?.('STOP · TIME IS UP', 'none', true);
          });
        } else {
          crackProgress = 1;
          const cycle = (elapsed - 5.5) % 9.2;
          if (cycle < 3.8) {
            frameIdx = 5;
          } else if (cycle < 6.8) {
            useExprSheet = true;
          } else {
            frameIdx = 4;
          }
        }
      } else if (curMode === 'stop') {
        frameIdx = 4;
        const p = Math.min(1, elapsed / 0.28);
        lungeScale = 0.94 + 0.06 * (1 - Math.pow(1 - p, 3));
        emitOnce('m_stop', () => {
          headY.vel += 48;
          hairSwayX.vel += 52;
          spawnRipple(CW * 0.34, CH * 0.58, 'rgba(251, 191, 36, 0.75)');
          onVoiceCueRef.current?.('stop');
          onPhaseRef.current?.('STOP · CHECKMATE', 'none', true);
        });
      } else if (curMode === 'staredown') {
        frameIdx = 5;
        const p = Math.min(1, elapsed / 0.32);
        lungeY = (1 - p) * 12;
        emitOnce('m_stare', () => {
          headY.vel += 36;
          onVoiceCueRef.current?.('staredown');
          onPhaseRef.current?.('CALM STAREDOWN', 'none', false);
        });
      } else {
        useExprSheet = true;
        emitOnce('m_talk', () => {
          onVoiceCueRef.current?.('talk');
          onPhaseRef.current?.('SPEAKING DIRECTLY', 'none', false);
        });
      }

      // Compute natural anime blink curve (blinkT in 0..1) active on EVERY pose!
      let blinkT = 0;
      if (now >= nextBlinkMs) {
        if (blinkEndMs > now) {
          // Extended calm blink (e.g. during head-pat!)
          blinkT = 1;
        } else {
          const be = now - nextBlinkMs;
          if (be < 75) {
            blinkT = be / 75;
          } else if (be < 145) {
            blinkT = 1;
          } else if (be < 225) {
            blinkT = 1 - (be - 145) / 80;
          } else {
            blinkT = 0;
            nextBlinkMs = now + 2400 + Math.random() * 1800;
          }
        }
      }

      // Sample real-time zero-delay Web Audio lip-sync state (hardware audio clock + live AnalyserNode)
      const voiceLive = kiyotakaVoice.getLiveState();
      const rawMouth = voiceLive.playing ? voiceLive.mouthOpen : 0;
      // Fast asymmetric smoothing: crisp syllable attack, clean pause closure
      const alphaMouth = rawMouth > smoothMouth ? 0.68 : 0.44;
      smoothMouth += (rawMouth - smoothMouth) * alphaMouth;
      if (smoothMouth < 0.02) smoothMouth = 0;

      // When using the 4-frame Nano Banana expression strip, map blinkT + live voice lip-sync directly to frames 0..3
      if (useExprSheet) {
        if (blinkT > 0.72) {
          frameIdx = 2; // closed eyes
        } else if (blinkT > 0.22) {
          frameIdx = 1; // half-lid
        } else if (smoothMouth > 0.16) {
          frameIdx = 3; // speaking frame synced to voice syllables
        } else {
          frameIdx = 0;
        }
      }

      // Step coupled 60fps spring-damper physics (Torso -> Head -> Hair/Bangs secondary jiggle!)
      const breath = Math.sin(elapsed * 2.15);
      // Keep Kiyotaka's body & face centered and undistorted (no cursor-driven head/body shifting)
      const targetBodyX = 0;
      const targetHeadX = 0;
      const targetHeadY = 0;
      const targetHeadRot = 0;

      const curBodyX = stepSpring(bodyX, targetBodyX, dt);
      const curBodySquash = stepSpring(bodySquash, 0, dt);
      stepSpring(headX, targetHeadX, dt);
      const curHeadY = stepSpring(headY, targetHeadY, dt);
      const curHeadRot = stepSpring(headRot, targetHeadRot, dt);

      // Hair spring lags behind head velocity + mouse wake -> authentic anime hair jiggle!
      const hairTargetX = -headX.vel * 0.065 - mouseRef.current.velX * 3.8 + Math.sin(elapsed * 1.8) * 0.9;
      const hairTargetY = -headY.vel * 0.055 + breath * 0.9;
      stepSpring(hairSwayX, hairTargetX, dt);
      stepSpring(hairBounceY, hairTargetY, dt);

      // Clear & render
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CW, CH);

      // 1. Ambient golden-amber + indigo halo
      const grad = ctx.createRadialGradient(CW * 0.5, CH * 0.58, 12, CW * 0.5, CH * 0.58, 122);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
      grad.addColorStop(0.55, 'rgba(99, 102, 241, 0.11)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CW, CH);

      // 2. Broken-glass cracks, tap ripples & shards rendered BEHIND Kiyotaka so his face/mouth stay 100% clean
      // 2a. Progressive 4th-wall glass crack rays
      if (crackProgress > 0.01 && curMode === 'breach') {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const ray of CRACK_RAYS) {
          ctx.beginPath();
          const totalSegs = ray.length - 1;
          const activeLen = crackProgress * totalSegs;
          ctx.moveTo(ray[0][0] * CW, ray[0][1] * CH);
          for (let s = 0; s < totalSegs; s++) {
            const segT = Math.max(0, Math.min(1, activeLen - s));
            if (segT <= 0) break;
            const [x0, y0] = ray[s];
            const [x1, y1] = ray[s + 1];
            ctx.lineTo((x0 + (x1 - x0) * segT) * CW, (y0 + (y1 - y0) * segT) * CH);
          }
          ctx.strokeStyle = 'rgba(241, 245, 249, 0.36)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2b. Expanding glass-tap ripples
      ripples = ripples.filter((rp) => {
        rp.age += dt;
        if (rp.age >= rp.maxAge) return false;
        const p = rp.age / rp.maxAge;
        const ease = 1 - Math.pow(1 - p, 3);
        const radius = 12 + ease * 78;
        ctx.save();
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.lineWidth = 2.4 * (1 - p * 0.6);
        ctx.stroke();
        ctx.restore();
        return true;
      });

      // 2c. Physics-driven glass shards & golden dust motes
      shards = shards.filter((sh) => {
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.vy += 320 * dt;
        sh.vx *= 0.985;
        sh.rot += sh.vrot * dt;
        sh.alpha -= dt * 1.05;
        if (sh.alpha <= 0.02) return false;
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.globalAlpha = sh.alpha;
        ctx.fillStyle = sh.gold ? '#fbbf24' : 'rgba(226, 232, 240, 0.9)';
        ctx.beginPath();
        ctx.moveTo(0, -sh.size);
        ctx.lineTo(sh.size * 0.72, sh.size * 0.35);
        ctx.lineTo(-sh.size * 0.55, sh.size * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return true;
      });

      // 3. Single Seamless Intact Sprite Render ON TOP of glass effects (zero neck-split seam, zero face/head distortion)
      const activeImg = useExprSheet ? exprRef.current : stripRef.current;
      const spriteSize = 236;
      const srcX = frameIdx * FRAME_W;

      if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
        const scaleX = lungeScale * (1 - breath * 0.006 + curBodySquash * 0.075);
        const scaleY = lungeScale * (1 + breath * 0.012 - curBodySquash * 0.07);

        ctx.save();
        ctx.translate(CW / 2 + curBodyX * 0.25, CH + lungeY + curHeadY * 0.06);
        ctx.rotate(curHeadRot * 0.35);
        ctx.scale(scaleX, scaleY);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 10;

        ctx.drawImage(
          activeImg,
          srcX,
          0,
          FRAME_W,
          FRAME_H,
          -spriteSize / 2,
          -spriteSize,
          spriteSize,
          spriteSize
        );

        // Universal Anime Eyelid Blinks & Authentic Ayanokoji Lip-Sync Mouth in exact sprite coordinates
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        if (!useExprSheet && blinkT > 0.04) {
          drawUniversalEyelids(frameIdx, blinkT, spriteSize);
        }
        if (!useExprSheet && smoothMouth > 0.055) {
          drawUniversalMouth(frameIdx, smoothMouth, spriteSize);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, playSeed]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    if (relY < 0.52) {
      // Head-pat hit-zone: soft spring squish, hair jiggle bounce, and calm closed-eye blink!
      impulseRef.current = {
        headY: 130,
        headRot: (Math.random() - 0.5) * 1.4,
        hairX: (Math.random() > 0.5 ? 1 : -1) * 125,
        bodySquash: 0.72,
        forceBlinkMs: 520
      };
      soundEngine.playTick();
      onPoke?.('head');
    } else {
      // Glass/hands hit-zone: full 4th-wall knock & crack!
      impulseRef.current = {
        headY: 95,
        headRot: -0.7,
        hairX: 90,
        bodySquash: 0.85,
        forceBlinkMs: 0
      };
      onPoke?.('glass');
    }
  };

  return (
    <button
      type="button"
      className="ca-kiyotaka-canvas-btn"
      data-testid="kiyotaka-live-stage"
      data-anim-mode={mode}
      onClick={handleCanvasClick}
      title="Click his head to pat (jiggle + blink) or his hands to knock on the glass"
      aria-label="Kiyotaka Ayanokoji live 60fps spring-physics rig — click head to pat or hands to knock"
    >
      <img
        src={kiyotakaStripImg}
        alt=""
        aria-hidden="true"
        data-testid="kiyotaka-sprite-sheet"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
      />
      <img
        src={kiyotakaExprImg}
        alt=""
        aria-hidden="true"
        data-testid="kiyotaka-expr-sheet"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
      />
      <canvas ref={canvasRef} className="ca-kiyotaka-canvas" data-testid="kiyotaka-live-canvas" />
    </button>
  );
};
