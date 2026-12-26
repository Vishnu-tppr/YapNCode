import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'extension/dist');
const outPath = path.resolve(repoRoot, '../artifacts/file_generation/ttl=63d/output/YapNCode-Preview-1920x1200.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const layoutCss = fs.readFileSync(path.join(distDir, 'youtubeLayout.css'), 'utf8');
const panelCss = fs
  .readdirSync(path.join(distDir, 'assets'))
  .filter((f) => f.endsWith('.css'))
  .map((f) => fs.readFileSync(path.join(distDir, 'assets', f), 'utf8'))
  .join('\n');

const javaSvg = fs.readFileSync(path.join(repoRoot, 'extension/src/assets/icons/java.svg'), 'utf8');
const javaDataUri = `data:image/svg+xml;base64,${Buffer.from(javaSvg).toString('base64')}`;

const html = `<!DOCTYPE html>
<html class="yapncode-active">
<head>
<meta charset="utf-8" />
<style>${layoutCss}</style>
<style>
  body {
    margin: 0;
    background: #0f0f0f;
    color: #f1f1f1;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
  }
  /* Clean YouTube Masthead */
  .yt-masthead {
    height: 56px;
    padding: 0 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #0f0f0f;
    border-bottom: 1px solid rgba(255,255,255,0.06);
  }
  .yt-logo {
    display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 18px; letter-spacing: -0.03em;
  }
  .yt-play-badge {
    width: 28px; height: 20px; border-radius: 6px; background: #ff0033;
    display: inline-grid; place-items: center; font-size: 10px; color: #fff;
  }
  .yt-search {
    width: 340px; height: 34px; border-radius: 9999px;
    background: #181818; border: 1px solid #303030; padding: 0 16px;
    display: flex; align-items: center; color: #888; font-size: 13px;
  }
  /* YouTube Watch Area */
  .yt-stage {
    padding: 16px 20px;
  }
  .yt-video-box {
    width: 100%;
    aspect-ratio: 16/9;
    border-radius: 14px;
    overflow: hidden;
    position: relative;
    background: linear-gradient(180deg, #ffffff 0%, #f5f6f8 78%, #dadce0 100%);
    color: #111;
    box-shadow: 0 12px 32px rgba(0,0,0,0.45);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 28px 36px 0;
    box-sizing: border-box;
  }
  .slide-title {
    text-align: center;
    font-size: 46px;
    font-weight: 900;
    color: #176c7c;
    letter-spacing: -0.02em;
    margin: 4px 0 8px;
  }
  .slide-sub {
    text-align: center;
    font-size: 24px;
    font-weight: 800;
    color: #e69516;
    margin: 0 0 22px;
  }
  .slide-body {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 28px;
    flex: 1;
  }
  .char-grid {
    display: grid;
    grid-template-columns: repeat(10, 32px);
    border: 1px solid #d4d4d8;
    border-radius: 6px;
    overflow: hidden;
    background: #fff;
    margin-top: 14px;
  }
  .char-idx {
    text-align: center; font-size: 14px; font-weight: 700; color: #176c7c; padding: 6px 0;
    border-right: 1px solid #e4e4e7; border-bottom: 1px solid #e4e4e7;
  }
  .char-val {
    text-align: center; font-size: 16px; font-weight: 800; color: #fff; background: #f2b71d; padding: 7px 0;
    border-right: 1px solid #fff3;
  }
  .slide-code {
    font-family: "Cascadia Code", Consolas, monospace;
    font-size: 19px;
    line-height: 1.6;
    font-weight: 700;
    color: #8b1e1e;
    margin: 0;
  }
  .slide-code .teal { color: #0e7a6d; }
  .yt-controls {
    margin: 0 -36px;
    padding: 12px 18px 10px;
    background: linear-gradient(transparent, rgba(0,0,0,0.82));
    color: #fff;
  }
  .yt-scrubber {
    height: 4px; background: rgba(255,255,255,0.28); border-radius: 99px; margin-bottom: 8px; position: relative;
  }
  .yt-scrubber-fill {
    width: 28%; height: 100%; background: #ff0033; border-radius: 99px; position: relative;
  }
  .yt-scrubber-dot {
    width: 12px; height: 12px; border-radius: 50%; background: #ff0033;
    position: absolute; right: -6px; top: -4px;
  }
  .yt-ctrl-row {
    display: flex; justify-content: space-between; font-size: 12px; opacity: 0.92;
  }
  .yt-meta-title {
    font-size: 20px; font-weight: 700; margin: 16px 0 12px; color: #f5f5f7;
  }
  .yt-channel-row {
    display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;
  }
  .yt-ch-left { display: flex; align-items: center; gap: 12px; }
  .yt-avatar {
    width: 38px; height: 38px; border-radius: 50%; background: #1e293b;
    display: grid; place-items: center; font-weight: 800; color: #38bdf8; font-size: 13px;
  }
  .yt-sub-btn {
    background: #f1f1f1; color: #0f0f0f; border: 0; border-radius: 9999px;
    padding: 8px 16px; font-weight: 700; font-size: 13px;
  }
  .yt-actions { display: flex; gap: 8px; }
  .yt-act-pill {
    background: rgba(255,255,255,0.1); border-radius: 9999px; padding: 7px 14px;
    font-size: 12.5px; font-weight: 600; color: #f1f1f1;
  }
  .yt-desc {
    background: rgba(255,255,255,0.06); border-radius: 12px; padding: 14px 16px;
    font-size: 13px; line-height: 1.5; color: #d4d4d8;
  }
  /* Dark Modern Syntax Highlighting Preview inside Editor */
  .code-surface {
    padding: 14px 0;
    font-family: "SF Mono", "Cascadia Code", Consolas, monospace;
    font-size: 14px;
    line-height: 1.72;
    color: #cccccc;
  }
  .code-line {
    display: flex; padding: 0 18px 0 0;
  }
  .code-line.active-line {
    background: #222224;
  }
  .ln {
    width: 46px; text-align: right; padding-right: 18px; color: #6e7681; user-select: none; flex-shrink: 0;
  }
  .code-line.active-line .ln { color: #cccccc; }
  .kw { color: #569cd6; }
  .kc { color: #c586c0; }
  .ty { color: #4ec9b0; }
  .fn { color: #dcdcaa; }
  .vr { color: #9cdcfe; }
  .st { color: #ce9178; }
  .nu { color: #b5cea8; }
</style>
</head>
<body>
  <ytd-app>
    <div class="yt-masthead">
      <div class="yt-logo"><span class="yt-play-badge">▶</span><span>YouTube</span></div>
      <div class="yt-search">Search or ask a question</div>
      <div style="width:30px;height:30px;border-radius:50%;background:#334155;"></div>
    </div>
    <ytd-watch-flexy>
      <div class="yt-stage">
        <div class="yt-video-box">
          <div>
            <div class="slide-title">STRING PROGRAMS</div>
            <div class="slide-sub">Q. Print ASCII code of each character of a String</div>
            <div class="slide-body">
              <div class="char-grid">
                ${[0,1,2,3,4,5,6,7,8,9].map(i=>`<div class="char-idx">${i}</div>`).join('')}
                ${['I','T','S',' ','S','I','M','P','L','E'].map(c=>`<div class="char-val">${c === ' ' ? '&nbsp;' : c}</div>`).join('')}
              </div>
              <pre class="slide-code">for (int i = 0; i &lt; s.length(); i++)
{
  char c = s.charAt(i);
  <span class="teal">System.out.println(c+" "+(int)c);</span>
}</pre>
            </div>
          </div>
          <div class="yt-controls">
            <div class="yt-scrubber"><div class="yt-scrubber-fill"><span class="yt-scrubber-dot"></span></div></div>
            <div class="yt-ctrl-row"><span>▶  🔊  04:22 / 16:05</span><span>CC  ⚙  ▭  ⛶</span></div>
          </div>
        </div>
        <div class="yt-meta-title">Solve String Programs in Java</div>
        <div class="yt-channel-row">
          <div class="yt-ch-left">
            <div class="yt-avatar">&lt;&gt;</div>
            <div>
              <div style="font-weight:700;font-size:14px;">Simply Coding</div>
              <div style="font-size:12px;color:#a1a1aa;">157K subscribers</div>
            </div>
            <button class="yt-sub-btn">Subscribe</button>
          </div>
          <div class="yt-actions">
            <span class="yt-act-pill">👍 4.6K</span>
            <span class="yt-act-pill">↗ Share</span>
            <span class="yt-act-pill">✂ Clip</span>
            <span class="yt-act-pill">🔖 Save</span>
          </div>
        </div>
        <div class="yt-desc">
          <strong style="color:#fff;">181K views · 4 years ago</strong> #java #strings #dsa<br/>
          Learn how to solve any String program in Java step by step — printing ASCII codes, counting words, reversing, palindrome and more.
        </div>
      </div>
    </ytd-watch-flexy>
  </ytd-app>

  <div id="yapncode-host">
    <div id="yapncode-resizer"></div>
    <div style="flex:1;height:100%;overflow:hidden;">
      <style>${panelCss}</style>
      <div class="ca-shell">
        <header class="ca-header ca-glass-bar">
          <div class="ca-header-left">
            <span class="ca-brand"><span class="ca-brand-glyph">&lt;&gt;</span><span>YapNCode</span></span>
            <div class="ca-lang-select-wrap">
              <img src="${javaDataUri}" class="ca-file-icon" alt="" />
              <select class="ca-lang-select"><option>Java</option></select>
            </div>
          </div>
          <div class="ca-header-right">
            <button class="ca-pill ca-pill-run"><span>▶</span><span class="ca-collapse-label">Run</span><span class="ca-kbd">Ctrl+Enter</span></button>
            <button class="ca-pill"><span>▲</span><span class="ca-collapse-label">Open in Antigravity</span></button>
            <button class="ca-pill ca-pill-icon">⚙</button>
          </div>
        </header>

        <nav class="ca-tabs-bar">
          <div class="ca-tab active">
            <img src="${javaDataUri}" class="ca-file-icon" alt="" />
            <span>Main.java</span>
            <span class="ca-tab-close">×</span>
          </div>
          <button class="ca-pill ca-pill-icon" style="height:26px;width:26px;">+</button>
        </nav>

        <div class="ca-editor-wrap">
          <div class="code-surface">
            <div class="code-line"><span class="ln">1</span><span><span class="kw">public class</span> <span class="ty">Main</span> {</span></div>
            <div class="code-line"><span class="ln">2</span><span>    <span class="kw">public static void</span> <span class="fn">main</span>(<span class="ty">String</span>[] <span class="vr">args</span>) {</span></div>
            <div class="code-line"><span class="ln">3</span><span>        <span class="ty">String</span> <span class="vr">s</span> = <span class="st">"ITS SIMPLE"</span>;</span></div>
            <div class="code-line"><span class="ln">4</span><span>        <span class="kc">for</span> (<span class="kw">int</span> <span class="vr">i</span> = <span class="nu">0</span>; <span class="vr">i</span> &lt; <span class="vr">s</span>.<span class="fn">length</span>(); <span class="vr">i</span>++) {</span></div>
            <div class="code-line"><span class="ln">5</span><span>            <span class="kw">char</span> <span class="vr">c</span> = <span class="vr">s</span>.<span class="fn">charAt</span>(<span class="vr">i</span>);</span></div>
            <div class="code-line active-line"><span class="ln">6</span><span>            <span class="ty">System</span>.<span class="vr">out</span>.<span class="fn">println</span>(<span class="vr">c</span> + <span class="st">" "</span> + (<span class="kw">int</span>) <span class="vr">c</span>);</span></div>
            <div class="code-line"><span class="ln">7</span><span>        }</span></div>
            <div class="code-line"><span class="ln">8</span><span>    }</span></div>
            <div class="code-line"><span class="ln">9</span><span>}</span></div>
          </div>
        </div>

        <section class="ca-console-wrap">
          <div class="ca-console-bar">
            <div class="ca-segmented">
              <span class="ca-seg-thumb"></span>
              <button class="ca-seg-btn active">Output</button>
              <button class="ca-seg-btn">Input</button>
            </div>
            <span class="ca-exit-badge ok">✓ Exit code 0 <span style="opacity:0.75;">· 142ms</span></span>
          </div>
          <div class="ca-console-body">
            <pre class="ca-output-pre">I 73
T 84
S 83
  32
S 83
I 73
M 77
P 80
L 76
E 69</pre>
          </div>
        </section>

        <footer class="ca-footer ca-glass-bar">
          <div class="ca-footer-left">
            <button class="ca-pill"><span>🔖</span><span class="ca-collapse-label">Bookmark timestamp</span></button>
            <button class="ca-pill ca-pill-icon">↺</button>
            <button class="ca-pill ca-pill-icon">⏯</button>
          </div>
          <div class="ca-footer-right">
            <button class="ca-pill ca-pill-icon">⤓</button>
            <span class="ca-saved-status"><span class="ca-saved-dot"></span><span>Saved</span></span>
          </div>
        </footer>
      </div>
    </div>
  </div>
</body>
</html>`;

const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb']
});

try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForTimeout(200);
  await page.screenshot({ path: outPath, type: 'png' });
  console.log(`Preview PNG written to ${outPath}`);
} finally {
  await browser.close();
}
