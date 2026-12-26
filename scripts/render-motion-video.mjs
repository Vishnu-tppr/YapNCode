import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const audioWav = path.resolve(repoRoot, '../artifacts/file_generation/ttl=63d/intermediate/yapncode-motion-audio.wav');
const outMp4 = path.resolve(repoRoot, '../artifacts/file_generation/ttl=63d/output/YapNCode-Launch-Motion.mp4');
fs.mkdirSync(path.dirname(outMp4), { recursive: true });

const FPS = 30;
const DURATION = 16.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 480 frames

const iconSvg = (name) => {
  const raw = fs.readFileSync(path.join(repoRoot, `extension/src/assets/icons/${name}.svg`), 'utf8');
  return `data:image/svg+xml;base64,${Buffer.from(raw).toString('base64')}`;
};

const ICONS = {
  java: iconSvg('java'),
  python: iconSvg('python'),
  cpp: iconSvg('cpp'),
  javascript: iconSvg('javascript')
};

const stageHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  *, *::before, *::after {
    box-sizing: border-box;
    transition: none !important;
    animation: none !important;
  }
  html, body {
    margin: 0; padding: 0;
    width: 1920px; height: 1080px;
    overflow: hidden;
    background: #07080a;
    color: #f5f5f7;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative;
    width: 1920px; height: 1080px;
    overflow: hidden;
    perspective: 1800px;
    background: radial-gradient(circle at 50% 45%, #111418 0%, #07080a 72%);
  }
  /* Ambient Studio Emerald Glow */
  #aura {
    position: absolute;
    left: 50%; top: 50%;
    width: 1200px; height: 760px;
    transform: translate(-50%, -50%);
    background: radial-gradient(ellipse at center, rgba(34, 197, 94, 0.22) 0%, rgba(34, 197, 94, 0.05) 45%, transparent 72%);
    pointer-events: none;
    opacity: 0.45;
  }
  /* Subtle Studio Grid */
  #grid {
    position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(circle at 50% 50%, black 25%, transparent 78%);
    -webkit-mask-image: radial-gradient(circle at 50% 50%, black 25%, transparent 78%);
    pointer-events: none;
  }

  /* Camera Rig holding the Hero Floating Window */
  #camera {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    transform-style: preserve-3d;
    will-change: transform;
  }

  /* Hero Floating 55/45 Window (No OS taskbar / Chrome clutter!) */
  #hero-window {
    width: 1460px;
    height: 820px;
    border-radius: 22px;
    overflow: hidden;
    background: #121214;
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 42px 110px rgba(0, 0, 0, 0.78),
      0 0 0 1px rgba(0, 0, 0, 0.6);
    display: flex;
    position: relative;
    transform-style: preserve-3d;
  }

  /* Left 55%: Clean YouTube Watch Column */
  #yt-col {
    width: 55%;
    height: 100%;
    background: #0f0f0f;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    position: relative;
  }
  .yt-player {
    width: 100%;
    aspect-ratio: 16/9;
    border-radius: 14px;
    background: linear-gradient(180deg, #ffffff 0%, #f3f4f6 82%, #d4d4d8 100%);
    color: #111;
    padding: 24px 28px 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    box-shadow: 0 10px 28px rgba(0,0,0,0.45);
  }
  .sl-h1 { text-align: center; font-size: 36px; font-weight: 900; color: #176c7c; letter-spacing: -0.02em; }
  .sl-h2 { text-align: center; font-size: 18px; font-weight: 800; color: #e69516; margin-top: 4px; }
  .sl-row { display: flex; justify-content: space-between; align-items: center; gap: 18px; margin-top: 12px; }
  .sl-grid { display: grid; grid-template-columns: repeat(10, 26px); border: 1px solid #d4d4d8; border-radius: 6px; overflow: hidden; background: #fff; }
  .sl-i { text-align: center; font-size: 11px; font-weight: 700; color: #176c7c; padding: 4px 0; border-right: 1px solid #e4e4e7; border-bottom: 1px solid #e4e4e7; }
  .sl-v { text-align: center; font-size: 13px; font-weight: 800; color: #fff; background: #f2b71d; padding: 5px 0; border-right: 1px solid rgba(255,255,255,0.25); }
  .sl-code { font-family: "Cascadia Code", Consolas, monospace; font-size: 14px; font-weight: 700; line-height: 1.55; color: #8b1e1e; margin: 0; }
  .sl-code .t { color: #0e7a6d; }
  .yt-bar { margin: 0 -28px; padding: 10px 16px; background: linear-gradient(transparent, rgba(0,0,0,0.82)); color: #fff; }
  .yt-track { height: 4px; border-radius: 99px; background: rgba(255,255,255,0.26); margin-bottom: 6px; }
  .yt-fill { width: 28%; height: 100%; background: #ff0033; border-radius: 99px; }
  .yt-title { font-size: 20px; font-weight: 700; color: #f5f5f7; }
  .yt-meta { display: flex; align-items: center; gap: 12px; font-size: 13px; color: #a1a1aa; }
  .yt-chip { padding: 6px 14px; border-radius: 9999px; background: rgba(255,255,255,0.09); color: #f5f5f7; font-weight: 600; font-size: 12px; }

  /* Divider */
  .divider {
    width: 2px;
    background: rgba(255,255,255,0.12);
    height: 100%;
    flex-shrink: 0;
  }

  /* Right 45%: YapNCode Apple HIG + Liquid Glass Panel */
  #ca-col {
    width: 45%;
    height: 100%;
    background: #1f1f1f;
    display: flex;
    flex-direction: column;
    position: relative;
  }
  .ca-hdr {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 14px;
    background: rgba(31, 31, 31, 0.84);
    border-bottom: 1px solid rgba(255,255,255,0.1);
  }
  .ca-row { display: flex; align-items: center; gap: 8px; }
  .ca-logo { font-weight: 800; font-size: 15px; display: flex; align-items: center; gap: 6px; }
  .ca-logo .g { color: #22c55e; font-family: monospace; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    height: 32px; padding: 0 13px; border-radius: 9999px;
    border: 1px solid rgba(255,255,255,0.12);
    background: rgba(255,255,255,0.08);
    color: #f5f5f7; font-size: 12.5px; font-weight: 600;
    position: relative;
  }
  .pill-run {
    background: #22c55e; color: #0a0a0a; border-color: transparent; font-weight: 800;
    box-shadow: 0 0 22px rgba(34, 197, 94, 0.35);
  }
  .pill-run .kbd { font-family: monospace; font-size: 10.5px; opacity: 0.78; font-weight: 700; }
  .ico { width: 15px; height: 15px; display: inline-block; }

  /* Frosted High-Contrast Dropdown (Zero code bleed!) */
  #lang-dropdown {
    position: absolute;
    left: 122px; top: 52px;
    width: 196px;
    padding: 6px;
    border-radius: 14px;
    background: rgba(22, 22, 25, 0.96);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.72);
    z-index: 20;
    opacity: 0;
    transform-origin: top left;
  }
  .dd-item {
    display: flex; align-items: center; justify-content: space-between;
    padding: 7px 10px; border-radius: 9px; font-size: 12.5px; font-weight: 600; color: #d4d4d8;
  }
  .dd-item.sel { background: rgba(34, 197, 94, 0.16); color: #ffffff; }
  .dd-item.hov { background: rgba(255, 255, 255, 0.1); color: #ffffff; }
  .dd-foot {
    margin-top: 4px; padding: 6px 10px 4px;
    border-top: 1px solid rgba(255,255,255,0.08);
    font-size: 11px; color: #9ca3af; font-family: monospace;
  }

  .ca-tabs {
    display: flex; align-items: center; gap: 6px; padding: 8px 14px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .ca-tab {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 12px; border-radius: 9999px;
    background: rgba(255,255,255,0.11); border: 1px solid rgba(255,255,255,0.1);
    font-size: 12.5px; font-weight: 600;
  }

  /* Monaco Dark Modern Editor */
  .ca-ed {
    flex: 1 1 56%;
    background: #181818;
    padding: 14px 0;
    font-family: "SF Mono", "Cascadia Code", Consolas, monospace;
    font-size: 14px; line-height: 1.72;
  }
  .cl { display: flex; padding-right: 16px; }
  .cl.act { background: #222224; }
  .ln { width: 44px; text-align: right; padding-right: 16px; color: #6e7681; }
  .kw { color: #569cd6; } .kc { color: #c586c0; } .ty { color: #4ec9b0; }
  .fn { color: #dcdcaa; } .vr { color: #9cdcfe; } .st { color: #ce9178; } .nu { color: #b5cea8; }

  /* Console */
  .ca-con {
    flex: 0 0 31%;
    background: #181818;
    border-top: 1px solid rgba(255,255,255,0.1);
    display: flex; flex-direction: column;
  }
  .ca-con-bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 8px 14px; background: #1f1f1f;
    border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .seg {
    position: relative; display: inline-grid; grid-template-columns: 1fr 1fr;
    padding: 2px; border-radius: 9999px; background: rgba(118,118,128,0.24);
    border: 1px solid rgba(255,255,255,0.1);
  }
  #seg-thumb {
    position: absolute; top: 2px; bottom: 2px; left: 2px;
    width: calc(50% - 2px); border-radius: 9999px; background: rgba(255,255,255,0.2);
  }
  .seg-b { position: relative; z-index: 1; padding: 4px 14px; font-size: 12px; font-weight: 600; color: #e5e5e7; text-align: center; }
  #exit-badge {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 11px; border-radius: 9999px;
    background: rgba(34, 197, 94, 0.16); border: 1px solid rgba(34, 197, 94, 0.48);
    color: #4ade80; font-size: 12px; font-weight: 700;
    opacity: 0;
  }
  .ca-out {
    padding: 10px 16px;
    font-family: "SF Mono", "Cascadia Code", Consolas, monospace;
    font-size: 13px; line-height: 1.52; color: #e5e5e7;
    display: grid; grid-template-columns: repeat(2, 110px); gap: 2px 24px;
  }
  .out-row { opacity: 0; }

  .ca-ftr {
    display: flex; align-items: center; justify-content: space-between;
    padding: 9px 14px; background: rgba(31,31,31,0.88);
    border-top: 1px solid rgba(255,255,255,0.1);
  }
  .saved-dot { width: 8px; height: 8px; border-radius: 9999px; background: #22c55e; display: inline-block; }

  /* Synthetic Crisp Cursor */
  #cursor {
    position: absolute;
    left: 0; top: 0;
    width: 26px; height: 26px;
    z-index: 40;
    pointer-events: none;
    opacity: 0;
    filter: drop-shadow(0 4px 10px rgba(0,0,0,0.65));
  }

  /* Kinetic Typography Overlay (Skale Style) */
  #kinetic-wrap {
    position: absolute;
    left: 0; right: 0;
    top: 44px;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
    z-index: 60;
  }
  #k-eyebrow {
    padding: 6px 14px;
    border-radius: 9999px;
    background: rgba(34, 197, 94, 0.14);
    border: 1px solid rgba(34, 197, 94, 0.38);
    color: #4ade80;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    margin-bottom: 10px;
    opacity: 0;
  }
  #k-headline {
    font-size: 62px;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: #ffffff;
    text-shadow: 0 12px 38px rgba(0, 0, 0, 0.75);
    opacity: 0;
  }
  #k-headline .accent { color: #22c55e; }

  /* Scene 1 & Scene 7 Full-Stage Title / End Card */
  #center-card {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 70;
    opacity: 0;
  }
  .sting-badge {
    width: 88px; height: 88px; border-radius: 24px;
    background: linear-gradient(145deg, #22c55e, #15803d);
    display: grid; place-items: center;
    font-family: "SF Mono", Consolas, monospace;
    font-size: 36px; font-weight: 900; color: #07080a;
    box-shadow: 0 0 60px rgba(34, 197, 94, 0.48), inset 0 1px 0 rgba(255,255,255,0.45);
    margin-bottom: 22px;
  }
  .sting-title {
    font-size: 84px; font-weight: 900; letter-spacing: -0.04em; color: #ffffff;
  }
  .sting-title .g { color: #22c55e; }
  .sting-sub {
    font-size: 28px; font-weight: 600; color: rgba(235,235,245,0.72); margin-top: 8px; letter-spacing: -0.015em;
  }
  .sting-pill {
    margin-top: 26px; padding: 10px 22px; border-radius: 9999px;
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
    font-family: "SF Mono", Consolas, monospace; font-size: 14px; font-weight: 600; color: #e5e5e7;
  }

  /* Antigravity Floating Toast */
  #ag-toast {
    position: absolute;
    right: 26px; top: 60px;
    padding: 10px 16px; border-radius: 14px;
    background: rgba(24, 24, 28, 0.96);
    border: 1px solid rgba(34, 197, 94, 0.45);
    box-shadow: 0 18px 40px rgba(0,0,0,0.7);
    font-size: 12.5px; font-weight: 700; color: #4ade80;
    z-index: 30;
    opacity: 0;
  }
</style>
</head>
<body>
<div id="stage">
  <div id="aura"></div>
  <div id="grid"></div>

  <div id="kinetic-wrap">
    <div id="k-eyebrow">YAPNCODE</div>
    <div id="k-headline"></div>
  </div>

  <div id="camera">
    <div id="hero-window">
      <div id="yt-col">
        <div class="yt-player">
          <div>
            <div class="sl-h1">STRING PROGRAMS</div>
            <div class="sl-h2">Q. Print ASCII code of each character of a String</div>
            <div class="sl-row">
              <div class="sl-grid">
                ${[0,1,2,3,4,5,6,7,8,9].map(i=>`<div class="sl-i">${i}</div>`).join('')}
                ${['I','T','S',' ','S','I','M','P','L','E'].map(c=>`<div class="sl-v">${c === ' ' ? '&nbsp;' : c}</div>`).join('')}
              </div>
              <pre class="sl-code">for (int i = 0; i &lt; s.length(); i++)
{
  char c = s.charAt(i);
  <span class="t">System.out.println(c+" "+(int)c);</span>
}</pre>
            </div>
          </div>
          <div class="yt-bar">
            <div class="yt-track"><div class="yt-fill"></div></div>
            <div style="display:flex;justify-content:space-between;font-size:11px;"><span>▶  04:22 / 16:05</span><span>HD  ⛶</span></div>
          </div>
        </div>
        <div class="yt-title">Solve String Programs in Java</div>
        <div class="yt-meta">
          <strong style="color:#fff;">Simply Coding</strong> · 157K subscribers
          <span class="yt-chip">👍 4.6K</span>
          <span class="yt-chip">↗ Share</span>
        </div>
      </div>

      <div class="divider"></div>

      <div id="ca-col">
        <div class="ca-hdr">
          <div class="ca-row">
            <span class="ca-logo"><span class="g">&lt;&gt;</span><span>YapNCode</span></span>
            <span class="pill" id="lang-pill"><img class="ico" src="${ICONS.java}" />Java ▾</span>
          </div>
          <div class="ca-row">
            <span class="pill pill-run" id="run-pill">▶ Run <span class="kbd">Ctrl+Enter</span></span>
            <span class="pill" id="ag-pill">▲ Open in Antigravity</span>
          </div>
        </div>

        <div id="lang-dropdown">
          <div class="dd-item sel" id="dd-0"><span class="ca-row"><img class="ico" src="${ICONS.java}" />Java</span><span style="color:#22c55e;">✓</span></div>
          <div class="dd-item" id="dd-1"><span class="ca-row"><img class="ico" src="${ICONS.python}" />Python</span></div>
          <div class="dd-item" id="dd-2"><span class="ca-row"><img class="ico" src="${ICONS.cpp}" />C / C++</span></div>
          <div class="dd-item" id="dd-3"><span class="ca-row"><img class="ico" src="${ICONS.javascript}" />JavaScript</span></div>
          <div class="dd-foot">Runner · Piston 127.0.0.1</div>
        </div>

        <div id="ag-toast">▲ Opened in Antigravity · SHA-256 Synced</div>

        <div class="ca-tabs">
          <span class="ca-tab"><img class="ico" src="${ICONS.java}" />Main.java ×</span>
        </div>

        <div class="ca-ed">
          <div class="cl"><span class="ln">1</span><span><span class="kw">public class</span> <span class="ty">Main</span> {</span></div>
          <div class="cl"><span class="ln">2</span><span>    <span class="kw">public static void</span> <span class="fn">main</span>(<span class="ty">String</span>[] <span class="vr">args</span>) {</span></div>
          <div class="cl"><span class="ln">3</span><span>        <span class="ty">String</span> <span class="vr">s</span> = <span class="st">"ITS SIMPLE"</span>;</span></div>
          <div class="cl"><span class="ln">4</span><span>        <span class="kc">for</span> (<span class="kw">int</span> <span class="vr">i</span> = <span class="nu">0</span>; <span class="vr">i</span> &lt; <span class="vr">s</span>.<span class="fn">length</span>(); <span class="vr">i</span>++) {</span></div>
          <div class="cl"><span class="ln">5</span><span>            <span class="kw">char</span> <span class="vr">c</span> = <span class="vr">s</span>.<span class="fn">charAt</span>(<span class="vr">i</span>);</span></div>
          <div class="cl act"><span class="ln">6</span><span>            <span class="ty">System</span>.<span class="vr">out</span>.<span class="fn">println</span>(<span class="vr">c</span> + <span class="st">" "</span> + (<span class="kw">int</span>) <span class="vr">c</span>);</span></div>
          <div class="cl"><span class="ln">7</span><span>        }</span></div>
          <div class="cl"><span class="ln">8</span><span>    }</span></div>
          <div class="cl"><span class="ln">9</span><span>}</span></div>
        </div>

        <div class="ca-con">
          <div class="ca-con-bar">
            <div class="seg">
              <div id="seg-thumb"></div>
              <div class="seg-b">Output</div>
              <div class="seg-b">Input</div>
            </div>
            <span id="exit-badge">✓ Exit code 0 · 0.14s</span>
          </div>
          <div class="ca-out" id="out-rows">
            ${['I 73','T 84','S 83','  32','S 83','I 73','M 77','P 80','L 76','E 69']
              .map((line, i) => `<div class="out-row" id="or-${i}">${line.replace(' ', '&nbsp;')}</div>`)
              .join('')}
          </div>
        </div>

        <div class="ca-ftr">
          <span class="pill" id="bm-pill">🔖 Bookmark 04:22</span>
          <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#a1a1aa;" id="saved-wrap">
            <span class="saved-dot" id="saved-dot"></span><span>Saved</span>
          </span>
        </div>

        <!-- Crisp SVG Cursor -->
        <svg id="cursor" viewBox="0 0 24 24" fill="none">
          <path d="M4 2L19 12.2L11.8 13.8L8.4 20.8L4 2Z" fill="#ffffff" stroke="#0a0a0a" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
      </div>
    </div>
  </div>

  <!-- Opening / Closing Full-Stage Kinetic Card -->
  <div id="center-card">
    <div id="center-inner" style="display:flex;flex-direction:column;align-items:center;"></div>
  </div>
</div>

<script>
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x)));
  const easeInOutCubic = (x) => {
    const t = clamp(x);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  // Closed-form analytical damped spring (zero drift, deterministic at any FPS)
  function spring(t, t0, k = 320, c = 24) {
    const dt = t - t0;
    if (dt <= 0) return 0;
    const w0 = Math.sqrt(k);
    const zeta = c / (2 * w0);
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w0 * dt) * (Math.cos(wd * dt) + (zeta * w0 / wd) * Math.sin(wd * dt));
    }
    return 1 - Math.exp(-w0 * dt) * (1 + w0 * dt);
  }

  const camera = document.getElementById('camera');
  const hero = document.getElementById('hero-window');
  const aura = document.getElementById('aura');
  const eyebrow = document.getElementById('k-eyebrow');
  const headline = document.getElementById('k-headline');
  const centerCard = document.getElementById('center-card');
  const centerInner = document.getElementById('center-inner');
  const langDropdown = document.getElementById('lang-dropdown');
  const runPill = document.getElementById('run-pill');
  const agPill = document.getElementById('ag-pill');
  const agToast = document.getElementById('ag-toast');
  const bmPill = document.getElementById('bm-pill');
  const exitBadge = document.getElementById('exit-badge');
  const segThumb = document.getElementById('seg-thumb');
  const cursor = document.getElementById('cursor');
  const ddItems = [0,1,2,3].map(i => document.getElementById('dd-' + i));
  const outRows = Array.from({length: 10}, (_, i) => document.getElementById('or-' + i));

  function setHeadline(eb, html, alpha, yOffset = 0) {
    eyebrow.textContent = eb;
    eyebrow.style.opacity = alpha;
    eyebrow.style.transform = 'translateY(' + yOffset.toFixed(1) + 'px)';
    headline.innerHTML = html;
    headline.style.opacity = alpha;
    headline.style.transform = 'translateY(' + (yOffset * 1.4).toFixed(1) + 'px)';
  }

  window.renderFrame = function(t) {
    // Reset defaults
    centerCard.style.opacity = 0;
    langDropdown.style.opacity = 0;
    agToast.style.opacity = 0;
    cursor.style.opacity = 0;
    runPill.style.transform = 'scale(1)';
    agPill.style.transform = 'scale(1)';
    bmPill.style.transform = 'scale(1)';
    segThumb.style.transform = 'translateX(0%)';
    ddItems.forEach((el, idx) => { el.className = 'dd-item' + (idx === 0 ? ' sel' : ''); });

    // Scene 1 (0.0 - 1.8s): Kinetic Opener "Stop switching tabs."
    if (t < 1.8) {
      const pIn = easeOutExpo(t / 0.55);
      const pOut = t > 1.45 ? easeInOutCubic((t - 1.45) / 0.35) : 0;
      const alpha = pIn * (1 - pOut);
      hero.style.opacity = 0;
      setHeadline('', '', 0);
      centerCard.style.opacity = alpha;
      centerInner.innerHTML =
        '<div style="font-size:15px;font-weight:700;letter-spacing:0.14em;color:#4ade80;margin-bottom:14px;">YOUTUBE + MONACO</div>' +
        '<div class="sting-title" style="font-size:96px;transform:scale(' + lerp(0.92, 1.03, t / 1.8).toFixed(3) + ');">Stop switching <span class="g">tabs.</span></div>';
      aura.style.opacity = lerp(0.25, 0.55, t / 1.8);
      return;
    }

    // Scene 7 (14.4 - 16.0s): Final Logo Sting
    if (t >= 14.4) {
      const dt = t - 14.4;
      const sp = spring(t, 14.42, 340, 24);
      const outHero = clamp(1 - dt / 0.25);
      hero.style.opacity = outHero;
      hero.style.transform = 'scale(' + lerp(1.0, 0.88, 1 - outHero).toFixed(3) + ')';
      setHeadline('', '', 0);
      centerCard.style.opacity = clamp(dt / 0.22);
      const sc = lerp(0.84, 1.0, sp);
      centerInner.innerHTML =
        '<div class="sting-badge" style="transform:scale(' + sc.toFixed(3) + ');">&lt;&gt;</div>' +
        '<div class="sting-title" style="transform:translateY(' + lerp(18, 0, sp).toFixed(1) + 'px);">Yap<span class="g">NCode</span></div>' +
        '<div class="sting-sub">Watch. Code. Run.</div>' +
        '<div class="sting-pill">Chrome MV3 · Self-Hosted Piston · GPL-3.0</div>';
      aura.style.opacity = lerp(0.45, 0.85, clamp(dt / 0.6));
      return;
    }

    hero.style.opacity = 1;

    // Scene 2 (1.8 - 4.4s): 3D Hero Reveal (55/45 split settles from tilt)
    if (t < 4.4) {
      const sp = spring(t, 1.8, 280, 24);
      const rx = lerp(11, 0, sp);
      const ry = lerp(-13, 0, sp);
      const sc = lerp(0.86, 0.95, sp);
      const ty = lerp(50, 38, sp);
      camera.style.transform = 'translate3d(0px, ' + ty.toFixed(1) + 'px, 0px) scale(' + sc.toFixed(4) + ')';
      hero.style.transform = 'rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
      const txtIn = easeOutExpo((t - 1.95) / 0.45);
      const txtOut = t > 4.05 ? easeInOutCubic((t - 4.05) / 0.35) : 0;
      setHeadline('55/45 SPLIT · APPLE HIG', 'Code beside <span class="accent">YouTube.</span>', txtIn * (1 - txtOut), lerp(14, 0, txtIn));
      exitBadge.style.opacity = 0;
      outRows.forEach(r => r.style.opacity = 0);
      aura.style.opacity = 0.45;
      return;
    }

    // Scene 3 (4.4 - 7.0s): Macro Zoom on Language Pill + Material Icons + Dark Modern
    if (t < 7.0) {
      const spZoom = spring(t, 4.4, 300, 26);
      const sc = lerp(0.95, 1.88, spZoom);
      const tx = lerp(0, -340, spZoom);
      const ty = lerp(38, 240, spZoom);
      camera.style.transform = 'translate3d(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px, 0px) scale(' + sc.toFixed(4) + ')';
      hero.style.transform = 'rotateX(0deg) rotateY(' + lerp(0, 3.5, spZoom).toFixed(2) + 'deg)';

      // Cursor clicks Java dropdown at 4.95s, hovers Python/C++
      const cIn = easeOutExpo((t - 4.55) / 0.35);
      cursor.style.opacity = cIn;
      let cx = 185, cy = 32;
      if (t >= 4.95 && t < 6.45) {
        const ddSp = spring(t, 4.95, 420, 26);
        langDropdown.style.opacity = clamp(ddSp);
        langDropdown.style.transform = 'scale(' + lerp(0.88, 1.0, ddSp).toFixed(3) + ')';
        if (t >= 5.35 && t < 5.8) {
          cy = lerp(32, 100, easeInOutCubic((t - 5.35) / 0.25));
          ddItems[1].className = 'dd-item hov';
        } else if (t >= 5.8) {
          cy = lerp(100, 134, easeInOutCubic((t - 5.8) / 0.25));
          ddItems[2].className = 'dd-item hov';
        }
      }
      cursor.style.transform = 'translate(' + cx.toFixed(1) + 'px, ' + cy.toFixed(1) + 'px)';

      const txtIn = easeOutExpo((t - 4.5) / 0.4);
      const txtOut = t > 6.65 ? easeInOutCubic((t - 6.65) / 0.35) : 0;
      setHeadline('MONACO · MATERIAL ICONS', 'Five languages. <span class="accent">Dark Modern.</span>', txtIn * (1 - txtOut), lerp(14, 0, txtIn));
      exitBadge.style.opacity = 0;
      outRows.forEach(r => r.style.opacity = 0);
      return;
    }

    // Scene 4 (7.0 - 10.4s): Hero Run Press -> Whip-Pan Down -> Exit code 0 Pop + ASCII rows
    if (t < 10.4) {
      const spPan1 = spring(t, 7.0, 320, 26);
      const whipDown = t > 8.05 ? spring(t, 8.05, 340, 26) : 0;
      const sc = lerp(1.88, 2.05, spPan1) - whipDown * 0.25;
      const tx = lerp(-340, -560, spPan1) + whipDown * 70;
      const ty = lerp(240, 260, spPan1) - whipDown * 520;
      camera.style.transform = 'translate3d(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px, 0px) scale(' + sc.toFixed(4) + ')';
      hero.style.transform = 'rotateX(0deg) rotateY(0deg)';

      // Cursor presses Run button at 7.65s (Matiks scale 0.94 squash)
      if (t < 8.15) {
        cursor.style.opacity = 1;
        cursor.style.transform = 'translate(410px, 30px)';
        if (t >= 7.65 && t < 7.88) {
          const press = Math.sin(((t - 7.65) / 0.23) * Math.PI);
          runPill.style.transform = 'scale(' + (1 - 0.06 * press).toFixed(3) + ')';
        }
      }

      // Exit code 0 spring pop at 8.35s + emerald aura pulse + 10 ASCII rows stagger
      if (t >= 8.35) {
        const pop = spring(t, 8.35, 500, 26);
        exitBadge.style.opacity = clamp(pop);
        exitBadge.style.transform = 'scale(' + lerp(0.80, 1.0, pop).toFixed(3) + ')';
        aura.style.opacity = 0.45 + 0.35 * Math.exp(-(t - 8.35) / 0.45);
        outRows.forEach((row, idx) => {
          const rt = t - (8.40 + idx * 0.065);
          if (rt > 0) {
            const rp = easeOutExpo(rt / 0.16);
            row.style.opacity = rp;
            row.style.transform = 'translateY(' + lerp(8, 0, rp).toFixed(1) + 'px)';
          } else {
            row.style.opacity = 0;
          }
        });
      } else {
        exitBadge.style.opacity = 0;
        outRows.forEach(r => r.style.opacity = 0);
      }

      const txtIn = easeOutExpo((t - 7.1) / 0.4);
      const txtOut = t > 10.05 ? easeInOutCubic((t - 10.05) / 0.35) : 0;
      const head = t < 8.3 ? 'Run in <span class="accent">milliseconds.</span>' : 'Exit code <span class="accent">0.</span>';
      setHeadline('SELF-HOSTED PISTON', head, txtIn * (1 - txtOut), lerp(12, 0, txtIn));
      return;
    }

    // Scene 5 (10.4 - 12.8s): Open in Antigravity + SHA-256 Two-Way Sync
    if (t < 12.8) {
      const sp = spring(t, 10.4, 320, 26);
      const sc = lerp(1.80, 1.72, sp);
      const tx = lerp(-490, -560, sp);
      const ty = lerp(-260, 235, sp);
      camera.style.transform = 'translate3d(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px, 0px) scale(' + sc.toFixed(4) + ')';
      hero.style.transform = 'rotateY(' + lerp(0, 6.5, sp).toFixed(2) + 'deg)';

      // Keep stdout visible
      exitBadge.style.opacity = 1;
      outRows.forEach(r => { r.style.opacity = 1; r.style.transform = 'none'; });

      cursor.style.opacity = 1;
      cursor.style.transform = 'translate(545px, 30px)';
      if (t >= 11.15 && t < 11.38) {
        const press = Math.sin(((t - 11.15) / 0.23) * Math.PI);
        agPill.style.transform = 'scale(' + (1 - 0.06 * press).toFixed(3) + ')';
      }
      if (t >= 11.30) {
        const tp = spring(t, 11.30, 420, 26);
        agToast.style.opacity = clamp(tp);
        agToast.style.transform = 'translateY(' + lerp(-10, 0, tp).toFixed(1) + 'px) scale(' + lerp(0.92, 1, tp).toFixed(3) + ')';
      }

      const txtIn = easeOutExpo((t - 10.5) / 0.4);
      const txtOut = t > 12.45 ? easeInOutCubic((t - 12.45) / 0.35) : 0;
      setHeadline('TWO-WAY DISK SYNC', 'Open in <span class="accent">Antigravity.</span>', txtIn * (1 - txtOut), lerp(12, 0, txtIn));
      return;
    }

    // Scene 6 (12.8 - 14.4s): 2-Beat Matiks Native Polish (Bookmark Snap + Segmented Glide)
    const sp6 = spring(t, 12.8, 360, 26);
    camera.style.transform = 'translate3d(' + lerp(-560, -410, sp6).toFixed(1) + 'px, ' + lerp(235, -340, sp6).toFixed(1) + 'px, 0px) scale(1.62)';
    hero.style.transform = 'rotateY(' + (t < 13.6 ? '-4deg' : '4deg') + ')';
    exitBadge.style.opacity = 1;
    outRows.forEach(r => { r.style.opacity = 1; r.style.transform = 'none'; });

    if (t >= 12.8 && t < 13.15) {
      const press = Math.sin(((t - 12.8) / 0.35) * Math.PI);
      bmPill.style.transform = 'scale(' + (1 - 0.06 * press).toFixed(3) + ')';
    }
    if (t >= 13.6) {
      const glide = spring(t, 13.6, 500, 30);
      segThumb.style.transform = 'translateX(' + (glide * 100).toFixed(1) + '%)';
    }
    setHeadline('MATIKS MOTION + AUDIO', 'Built like <span class="accent">native.</span>', 1, 0);
  };
</script>
</body>
</html>`;

const framesDir = '/tmp/ca_frames';
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--font-render-hinting=none',
    '--force-color-profile=srgb'
  ]
});

const startMs = Date.now();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.setContent(stageHtml, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    const t = frame / FPS;
    await page.evaluate((sec) => window.renderFrame(sec), t);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 95,
      fromSurface: true,
      clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 }
    });
    const fname = path.join(framesDir, `frame_${String(frame).padStart(4, '0')}.jpg`);
    fs.writeFileSync(fname, Buffer.from(data, 'base64'));
    if (frame % 120 === 0) {
      console.log(`Captured frame ${frame}/${TOTAL_FRAMES} (${((Date.now() - startMs) / 1000).toFixed(1)}s)`);
    }
  }
} finally {
  await browser.close();
}

console.log(`Frames captured in ${((Date.now() - startMs) / 1000).toFixed(1)}s. Encoding with FFmpeg...`);
const ffmpeg = spawn(
  'ffmpeg',
  [
    '-y',
    '-framerate', String(FPS),
    '-i', path.join(framesDir, 'frame_%04d.jpg'),
    '-i', audioWav,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '17',
    '-pix_fmt', 'yuv420p',
    '-x264-params', 'aq-mode=3:aq-strength=0.8',
    '-vf', 'scale=1920:1080:flags=lanczos,noise=alls=1:allf=t+u',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    '-color_range', 'tv',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    '-shortest',
    '-movflags', '+faststart',
    outMp4
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);

let ffmpegErr = '';
ffmpeg.stderr.on('data', (d) => { ffmpegErr += d.toString(); });
const code = await new Promise((resolve) => ffmpeg.on('close', resolve));
fs.rmSync(framesDir, { recursive: true, force: true });
if (code !== 0) {
  console.error('FFmpeg failed:', ffmpegErr.slice(-800));
  process.exit(1);
}
const sizeMb = (fs.statSync(outMp4).size / (1024 * 1024)).toFixed(2);
console.log(`Encoded ${TOTAL_FRAMES} frames in ${((Date.now() - startMs) / 1000).toFixed(1)}s -> ${outMp4} (${sizeMb} MB)`);
