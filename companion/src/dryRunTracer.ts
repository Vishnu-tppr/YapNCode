import { spawn, spawnSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type DryRunLanguage = 'java' | 'python' | 'javascript' | 'c' | 'cpp';

export interface DryRunStep {
  step: number;
  line: number;
  code: string;
  method: string;
  className: string;
  vars: Record<string, string>;
  changedVars: string[];
  outputSoFar: string;
}

export interface DryRunResult {
  supported: boolean;
  steps: DryRunStep[];
  finalOutput: string;
  stderr: string;
  exitCode: number;
  truncated: boolean;
}

export interface DryRunOptions {
  language: string;
  source: string;
  stdin?: string;
  mainClass?: string;
  maxSteps?: number;
  timeoutMs?: number;
  tracerDir?: string;
  signal?: AbortSignal;
}

const DEFAULT_MAX_STEPS = 400;
const DEFAULT_TIMEOUT_MS = 5000;
const MAX_ALLOWED_STEPS = 1000;
const MAX_ALLOWED_TIMEOUT_MS = 15000;
const SAFE_JAVA_CLASS_RE = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;

let cachedPythonBin: string | null = null;
let cachedJavaTracerDir: string | null = null;
let cachedJavaTracerMtime = 0;

function resolveDefaultTracerDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, 'tracers'),
    path.resolve(here, '..', 'tracers'),
    path.resolve(here, '..', 'src', 'tracers')
  ];
  for (const dir of candidates) {
    if (fsSync.existsSync(path.join(dir, 'trace_runner.py'))) {
      return dir;
    }
  }
  return candidates[0];
}

function resolvePythonBin(): string {
  if (cachedPythonBin) return cachedPythonBin;
  const candidates = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['--version'], { stdio: 'ignore', timeout: 3000, windowsHide: true });
    if (probe.status === 0) {
      cachedPythonBin = bin;
      return bin;
    }
  }
  return candidates[0];
}

function ensureCompiledJavaTracer(tracerDir: string): string {
  const srcJava = path.join(tracerDir, 'YapNCodeJdiTracer.java');
  const prebuilt = path.join(tracerDir, 'YapNCodeJdiTracer.class');
  const srcMtime = fsSync.existsSync(srcJava) ? fsSync.statSync(srcJava).mtimeMs : 0;

  if (cachedJavaTracerDir && cachedJavaTracerMtime >= srcMtime && fsSync.existsSync(path.join(cachedJavaTracerDir, 'YapNCodeJdiTracer.class'))) {
    return cachedJavaTracerDir;
  }

  if (fsSync.existsSync(prebuilt)) {
    const prebuiltMtime = fsSync.statSync(prebuilt).mtimeMs;
    if (prebuiltMtime >= srcMtime) {
      cachedJavaTracerDir = tracerDir;
      cachedJavaTracerMtime = prebuiltMtime;
      return tracerDir;
    }
  }

  if (!fsSync.existsSync(srcJava)) {
    throw new Error(`Missing Java tracer source at ${srcJava}`);
  }

  const cacheDir = path.join(os.tmpdir(), 'yapncode-jdi-tracer-classes');
  fsSync.mkdirSync(cacheDir, { recursive: true });
  const cachedClass = path.join(cacheDir, 'YapNCodeJdiTracer.class');
  if (!fsSync.existsSync(cachedClass) || fsSync.statSync(cachedClass).mtimeMs < srcMtime) {
    const compile = spawnSync('javac', ['-proc:none', '-d', cacheDir, srcJava], { encoding: 'utf8' });
    if (compile.status !== 0) {
      throw new Error(
        `Failed to compile YapNCodeJdiTracer.java: ${(compile.stderr || compile.stdout || '').trim()}`
      );
    }
  }
  cachedJavaTracerDir = cacheDir;
  cachedJavaTracerMtime = fsSync.statSync(cachedClass).mtimeMs;
  return cacheDir;
}

/** Infer Java entrypoint class (package-qualified if `package` exists) from source code first. */
export function inferJavaMainClass(source: string, fallbackHint?: string): { fqn: string; fileStem: string } {
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const pkgMatch = clean.match(/\bpackage\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*;/);
  const pkg = pkgMatch ? pkgMatch[1] : '';

  const pubMatch = clean.match(/\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_]\w*)/);
  let simpleName = pubMatch?.[1] ?? '';

  if (!simpleName) {
    const classDecls = [...clean.matchAll(/\bclass\s+([A-Za-z_]\w*)/g)];
    const mainIdx = clean.search(/\bstatic\s+void\s+main\s*\(/);
    if (mainIdx >= 0 && classDecls.length > 0) {
      let best = classDecls[0][1];
      for (const m of classDecls) {
        if ((m.index ?? 0) < mainIdx) best = m[1];
      }
      simpleName = best;
    } else {
      simpleName = classDecls[0]?.[1] ?? '';
    }
  }

  if (!simpleName && fallbackHint) {
    const stripped = fallbackHint.replace(/\.java$/i, '').trim();
    if (SAFE_JAVA_CLASS_RE.test(stripped)) {
      simpleName = stripped.split('.').pop() || 'Main';
    }
  }

  if (!simpleName || !/^[A-Za-z_]\w*$/.test(simpleName)) {
    simpleName = 'Main';
  }

  const fqn = pkg ? `${pkg}.${simpleName}` : simpleName;
  return { fqn, fileStem: simpleName };
}

export async function runDryRunTrace(opts: DryRunOptions): Promise<DryRunResult> {
  const lang = opts.language.toLowerCase();
  if (lang !== 'java' && lang !== 'python' && lang !== 'javascript' && lang !== 'c' && lang !== 'cpp') {
    return {
      supported: false,
      steps: [],
      finalOutput: '',
      stderr: 'Dry Run not supported yet',
      exitCode: 0,
      truncated: false
    };
  }

  const maxSteps = Math.max(1, Math.min(opts.maxSteps ?? DEFAULT_MAX_STEPS, MAX_ALLOWED_STEPS));
  const timeoutMs = Math.max(500, Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, MAX_ALLOWED_TIMEOUT_MS));
  const stdinText = opts.stdin ?? '';
  const tracerDir = opts.tracerDir ?? resolveDefaultTracerDir();

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yapncode-dryrun-'));
  try {
    const stdinFile = path.join(tmpDir, 'stdin.txt');
    await fs.writeFile(stdinFile, stdinText, 'utf8');

    if (lang === 'python') {
      const srcFile = path.join(tmpDir, 'main.py');
      await fs.writeFile(srcFile, opts.source, 'utf8');
      const runner = path.join(tracerDir, 'trace_runner.py');
      return await execJsonProcess(
        resolvePythonBin(),
        [
          runner,
          '--source',
          srcFile,
          '--stdin-file',
          stdinFile,
          '--max-steps',
          String(maxSteps),
          '--timeout-ms',
          String(timeoutMs)
        ],
        timeoutMs + 2000,
        opts.signal
      );
    }

    if (lang === 'javascript') {
      const srcFile = path.join(tmpDir, 'main.js');
      await fs.writeFile(srcFile, opts.source, 'utf8');
      const runner = path.join(tracerDir, 'trace_js_runner.mjs');
      return await execJsonProcess(
        process.execPath,
        [
          runner,
          '--source',
          srcFile,
          '--stdin-file',
          stdinFile,
          '--max-steps',
          String(maxSteps),
          '--timeout-ms',
          String(timeoutMs)
        ],
        timeoutMs + 2000,
        opts.signal
      );
    }

    if (lang === 'c' || lang === 'cpp') {
      const ext = lang === 'cpp' ? 'main.cpp' : 'main.c';
      const srcFile = path.join(tmpDir, ext);
      await fs.writeFile(srcFile, opts.source, 'utf8');
      const runner = path.join(tracerDir, 'trace_c_cpp_runner.py');
      return await execJsonProcess(
        resolvePythonBin(),
        [
          runner,
          '--language',
          lang,
          '--source',
          srcFile,
          '--stdin-file',
          stdinFile,
          '--max-steps',
          String(maxSteps),
          '--timeout-ms',
          String(timeoutMs)
        ],
        timeoutMs + 4000,
        opts.signal
      );
    }

    const classPathDir = ensureCompiledJavaTracer(tracerDir);
    const { fqn, fileStem } = inferJavaMainClass(opts.source, opts.mainClass);
    const srcFile = path.join(tmpDir, `${fileStem}.java`);
    await fs.writeFile(srcFile, opts.source, 'utf8');
    return await execJsonProcess(
      'java',
      [
        '-XX:TieredStopAtLevel=1',
        '-cp',
        classPathDir,
        'YapNCodeJdiTracer',
        '--source',
        srcFile,
        '--class',
        fqn,
        '--stdin-file',
        stdinFile,
        '--max-steps',
        String(maxSteps),
        '--timeout-ms',
        String(timeoutMs)
      ],
      timeoutMs + 4000,
      opts.signal
    );
  } finally {
    try { await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* ignore Windows handle release race */ }
  }
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      killer.on('error', () => { /* ignore */ });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already exited
    }
  }
}

function execJsonProcess(
  cmd: string,
  args: string[],
  hardKillMs: number,
  signal?: AbortSignal
): Promise<DryRunResult> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({
        supported: true,
        steps: [],
        finalOutput: '',
        stderr: 'Dry run aborted',
        exitCode: 130,
        truncated: false
      });
      return;
    }

    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      killProcessTree(child.pid);
      resolve({
        supported: true,
        steps: [],
        finalOutput: '',
        stderr: 'Dry run aborted',
        exitCode: 130,
        truncated: false
      });
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        killProcessTree(child.pid);
        resolve({
          supported: true,
          steps: [],
          finalOutput: '',
          stderr: `Tracer process timed out after ${hardKillMs}ms`,
          exitCode: 124,
          truncated: true
        });
      }
    }, hardKillMs);

    const MAX_STREAM_BYTES = 1024 * 1024;
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let outputOverflowed = false;
    child.stdout.on('data', (chunk: Buffer) => {
      if (stdoutBytes + chunk.length > MAX_STREAM_BYTES) {
        outputOverflowed = true;
        if (!settled) {
          settled = true;
          cleanup();
          killProcessTree(child.pid);
          resolve({
            supported: true,
            steps: [],
            finalOutput: '',
            stderr: 'Tracer output exceeded 1 MB limit',
            exitCode: 124,
            truncated: true
          });
        }
        return;
      }
      stdoutBytes += chunk.length;
      stdoutChunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBytes + chunk.length > MAX_STREAM_BYTES) {
        if (!outputOverflowed) {
          stderrChunks.push(Buffer.from('\n... [stderr truncated at 1 MB]'));
          outputOverflowed = true;
        }
        return;
      }
      stderrBytes += chunk.length;
      stderrChunks.push(chunk);
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        supported: true,
        steps: [],
        finalOutput: '',
        stderr: `Failed to launch tracer (${cmd}): ${err.message}`,
        exitCode: 1,
        truncated: false
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      const out = Buffer.concat(stdoutChunks).toString('utf8').trim();
      const err = Buffer.concat(stderrChunks).toString('utf8').trim();
      try {
        const parsed = JSON.parse(out) as DryRunResult;
        resolve(parsed);
      } catch {
        resolve({
          supported: true,
          steps: [],
          finalOutput: '',
          stderr: err || `Invalid JSON from tracer: ${out.slice(0, 300)}`,
          exitCode: code ?? 1,
          truncated: false
        });
      }
    });
  });
}
