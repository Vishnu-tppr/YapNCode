import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const extRoot = path.join(repoRoot, 'extension');
const distDir = path.join(extRoot, 'dist');
const workersDir = path.join(distDir, 'workers');
const iconsOutDir = path.join(distDir, 'icons');

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(workersDir, { recursive: true });
fs.mkdirSync(iconsOutDir, { recursive: true });

// 1. Build MV3 content script & background service worker (IIFE / ESM)
await esbuild.build({
  entryPoints: [path.join(extRoot, 'src/content/inject.ts')],
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outfile: path.join(distDir, 'content.js'),
  minify: true
});

await esbuild.build({
  entryPoints: [path.join(extRoot, 'src/background/serviceWorker.ts')],
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  outfile: path.join(distDir, 'background.js'),
  minify: true
});

// 2. Emit physical local Monaco Web Workers (prevents MV3 blob: CSP violations)
const monacoWorkers = [
  {
    name: 'editor.worker.js',
    entry: 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js'
  },
  {
    name: 'json.worker.js',
    entry: 'node_modules/monaco-editor/esm/vs/language/json/json.worker.js'
  },
  {
    name: 'css.worker.js',
    entry: 'node_modules/monaco-editor/esm/vs/language/css/css.worker.js'
  },
  {
    name: 'html.worker.js',
    entry: 'node_modules/monaco-editor/esm/vs/language/html/html.worker.js'
  },
  {
    name: 'ts.worker.js',
    entry: 'node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js'
  }
];

for (const w of monacoWorkers) {
  await esbuild.build({
    entryPoints: [path.join(repoRoot, w.entry)],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    outfile: path.join(workersDir, w.name),
    minify: true
  });
}

// 3. Copy manifest.json, youtubeLayout.css, icons/*.png, and THIRD_PARTY_NOTICES.txt
fs.copyFileSync(
  path.join(extRoot, 'manifest.json'),
  path.join(distDir, 'manifest.json')
);
fs.copyFileSync(
  path.join(extRoot, 'src/content/youtubeLayout.css'),
  path.join(distDir, 'youtubeLayout.css')
);
fs.copyFileSync(
  path.join(repoRoot, 'THIRD_PARTY_NOTICES.txt'),
  path.join(distDir, 'THIRD_PARTY_NOTICES.txt')
);

const iconsSrcDir = path.join(extRoot, 'icons');
if (fs.existsSync(iconsSrcDir)) {
  for (const file of fs.readdirSync(iconsSrcDir)) {
    if (file.endsWith('.png') || file.endsWith('.svg')) {
      fs.copyFileSync(path.join(iconsSrcDir, file), path.join(iconsOutDir, file));
    }
  }
}

console.log('Extension scripts, physical Monaco workers, icons, and manifest built to extension/dist');
