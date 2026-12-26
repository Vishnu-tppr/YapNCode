import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'extension/dist');
const layoutCss = fs.readFileSync(path.join(distDir, 'youtubeLayout.css'), 'utf8');
const panelCssFiles = fs
  .readdirSync(path.join(distDir, 'assets'))
  .filter((f) => f.endsWith('.css'))
  .map((f) => fs.readFileSync(path.join(distDir, 'assets', f), 'utf8'))
  .join('\n');

const matrix = [
  { name: '1920x1200 @ 100%', width: 1920, height: 1200, expectStacked: false },
  { name: '1920x1200 @ 150% (1280x800 CSS)', width: 1280, height: 800, expectStacked: false },
  { name: '1366x768 @ 100%', width: 1366, height: 768, expectStacked: false },
  { name: '1366x768 @ 150% (911x512 CSS)', width: 911, height: 512, expectStacked: false },
  { name: '800px @ 100%', width: 800, height: 900, expectStacked: true },
  { name: '800px @ 150% (533x600 CSS)', width: 533, height: 600, expectStacked: true }
];

const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-gpu']
});

let failures = 0;

try {
  for (const vp of matrix) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.setContent(`<!DOCTYPE html>
<html class="yapncode-active ${vp.expectStacked ? 'yapncode-stacked' : ''}">
<head>
  <meta charset="utf-8" />
  <style>${layoutCss}</style>
  <style>
    body { margin: 0; background: #0f0f0f; color: #fff; font-family: sans-serif; }
    #player-container-outer { aspect-ratio: 16/9; background: #222; }
    #secondary { width: 400px; background: #333; padding: 16px; }
  </style>
</head>
<body>
  <ytd-app>
    <ytd-watch-flexy>
      <div id="columns">
        <div id="primary">
          <div id="primary-inner">
            <div id="player-container-outer">
              <video class="html5-main-video"></video>
            </div>
            <h1>Solve String Programs in Java</h1>
          </div>
        </div>
        <div id="secondary"><div id="related">Recommended Videos</div></div>
      </div>
    </ytd-watch-flexy>
  </ytd-app>
  <div id="yapncode-host">
    <div id="yapncode-resizer"></div>
    <div id="yapncode-panel-sim" style="flex:1;height:100%;overflow:hidden;">
      <style>${panelCssFiles}</style>
      <div class="ca-shell">
        <header class="ca-header ca-glass-bar">
          <div class="ca-header-left">
            <span class="ca-brand"><span class="ca-brand-glyph">&lt;&gt;</span><span>YapNCode</span></span>
            <div class="ca-lang-select-wrap"><select class="ca-lang-select"><option>Java</option></select></div>
          </div>
          <div class="ca-header-right">
            <button class="ca-pill ca-pill-run"><span>▶</span><span class="ca-collapse-label">Run</span><span class="ca-kbd">Ctrl+Enter</span></button>
            <button class="ca-pill"><span>▲</span><span class="ca-collapse-label">Open in Antigravity</span></button>
            <button class="ca-pill ca-pill-icon">⚙</button>
          </div>
        </header>
        <nav class="ca-tabs-bar"><div class="ca-tab active">Main.java</div></nav>
        <div class="ca-editor-wrap"></div>
        <section class="ca-console-wrap">
          <div class="ca-console-bar">
            <div class="ca-segmented"><span class="ca-seg-thumb"></span><button class="ca-seg-btn active">Output</button><button class="ca-seg-btn">Input</button></div>
            <span class="ca-exit-badge ok">Exit code 0</span>
          </div>
          <div class="ca-console-body"><pre class="ca-output-pre">I 73\nT 84\nS 83</pre></div>
        </section>
        <footer class="ca-footer ca-glass-bar">
          <div class="ca-footer-left"><button class="ca-pill"><span>🔖</span><span class="ca-collapse-label">Bookmark timestamp</span></button></div>
          <div class="ca-footer-right"><span class="ca-saved-status"><span class="ca-saved-dot"></span><span>Saved</span></span></div>
        </footer>
      </div>
    </div>
  </div>
</body>
</html>`);

    const metrics = await page.evaluate(() => {
      const host = document.getElementById('yapncode-host');
      const sec = document.getElementById('secondary');
      const yt = document.querySelector('ytd-app');
      const shell = document.querySelector('.ca-shell');
      const hostRect = host.getBoundingClientRect();
      const ytRect = yt.getBoundingClientRect();
      return {
        docOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        panelOverflowX: shell.scrollWidth > shell.clientWidth,
        secondaryHidden: getComputedStyle(sec).display === 'none',
        ytWidth: Math.round(ytRect.width),
        hostWidth: Math.round(hostRect.width),
        hostTop: Math.round(hostRect.top)
      };
    });

    const splitOk = vp.expectStacked
      ? metrics.hostTop > 100 && metrics.hostWidth === vp.width
      : Math.abs(metrics.ytWidth - Math.round(vp.width * 0.55)) <= 2 &&
        Math.abs(metrics.hostWidth - Math.round(vp.width * 0.45)) <= 2;

    const ok =
      !metrics.docOverflowX &&
      !metrics.panelOverflowX &&
      metrics.secondaryHidden &&
      splitOk &&
      errors.length === 0;

    console.log(
      `${ok ? 'PASS' : 'FAIL'} [${vp.name}] YT=${metrics.ytWidth}px Panel=${metrics.hostWidth}px stacked=${vp.expectStacked} overflowX=${metrics.docOverflowX}/${metrics.panelOverflowX} secHidden=${metrics.secondaryHidden}`
    );
    if (!ok) failures++;
    await page.close();
  }
} finally {
  await browser.close();
}

if (failures > 0) {
  console.error(`Layout matrix failed (${failures} failure(s)).`);
  process.exit(1);
}
console.log('All 6 responsive viewport/zoom layout checks passed with zero horizontal scrolling.');
