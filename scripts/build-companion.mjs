import * as esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'companion/dist');
const srcTracersDir = path.join(repoRoot, 'companion/src/tracers');
const distTracersDir = path.join(outDir, 'tracers');

fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(repoRoot, 'companion/src/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: path.join(outDir, 'index.js'),
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
  }
});

if (fs.existsSync(srcTracersDir)) {
  fs.mkdirSync(distTracersDir, { recursive: true });
  for (const entry of fs.readdirSync(srcTracersDir)) {
    const srcPath = path.join(srcTracersDir, entry);
    if (!fs.statSync(srcPath).isFile() || entry.endsWith('.class')) continue;
    fs.copyFileSync(srcPath, path.join(distTracersDir, entry));
  }
  const jdiSource = path.join(distTracersDir, 'YapNCodeJdiTracer.java');
  if (fs.existsSync(jdiSource)) {
    const compile = spawnSync('javac', ['--release', '17', '-d', distTracersDir, jdiSource], { encoding: 'utf8' });
    if (compile.status !== 0) {
      console.warn(
        'Warning: could not pre-compile YapNCodeJdiTracer.java (will compile on demand):',
        compile.error?.message || compile.stderr || 'unknown error'
      );
    }
  }
}

console.log('Companion built to companion/dist/index.js');
