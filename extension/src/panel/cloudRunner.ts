import type { LanguageId, RunResult } from '../shared/types';

const CLOUD_TIMEOUT_MS = 10_000;

interface GodboltLine {
  text?: string;
}

interface GodboltResponse {
  code?: number;
  didExecute?: boolean;
  stdout?: GodboltLine[];
  stderr?: GodboltLine[];
  buildResult?: {
    code?: number;
    stdout?: GodboltLine[];
    stderr?: GodboltLine[];
  };
}

interface WandboxResponse {
  status?: string;
  signal?: string;
  compiler_error?: string;
  compiler_message?: string;
  program_output?: string;
  program_error?: string;
}

const GODBOLT_COMPILERS: Record<Exclude<LanguageId, 'web' | 'javascript'>, string> = {
  java: 'java2100',
  python: 'python312',
  c: 'cg142',
  cpp: 'g142'
};

function joinLines(lines?: GodboltLine[]): string {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  return lines.map((l) => l.text ?? '').join('\n');
}

function stripJavaCommentsAndStrings(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

function prepareJavaSource(files: Array<{ name: string; content: string }>): string {
  // Treat files[0] (the active tab) as the sole entry point.
  // Exclude other Java tabs that define their own main() method (standalone programs like
  // Helper3.java) so Compiler Explorer never executes an alphabetically earlier tab with no output.
  // Genuine helper classes (no main()) are still included with their imports hoisted to the top.
  const mainRe = /\b(?:public\s+static|static\s+public)\s+void\s+main\s*\(\s*(?:final\s+)?String\b/;
  const selected = files.filter((f, idx) => idx === 0 || !mainRe.test(stripJavaCommentsAndStrings(f.content)));

  const imports = new Set<string>();
  const bodies = selected.map((f) => {
    let src = f.content.replace(/^\s*package\s+[^;]+;\s*$/gm, '');
    src = src.replace(/^\s*import\s+[^;]+;\s*$/gm, (m) => {
      imports.add(m.trim());
      return '';
    });
    src = src.replace(/\bpublic\s+class\b/g, 'class');
    return src.trim();
  });

  const importBlock = Array.from(imports).join('\n');
  const bodyBlock = bodies.filter(Boolean).join('\n\n');
  return importBlock ? `${importBlock}\n\n${bodyBlock}` : bodyBlock;
}

class CloudTimeoutError extends Error {
  constructor() {
    super('Cloud execution timed out');
    this.name = 'CloudTimeoutError';
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new CloudTimeoutError();
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function runViaGodbolt(
  language: Exclude<LanguageId, 'web' | 'javascript'>,
  files: Array<{ name: string; content: string }>,
  stdin: string,
  signal?: AbortSignal
): Promise<RunResult> {
  const started = Date.now();
  const compiler = GODBOLT_COMPILERS[language];
  // Only Java supports multi-file helper classes in a single compilation unit;
  // for Python/C/C++, always execute only the active file (files[0]).
  const source =
    language === 'java'
      ? prepareJavaSource(files)
      : files[0]?.content ?? '';

  try {
    const res = await fetchWithTimeout(
      `https://godbolt.org/api/compiler/${compiler}/compile`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          source,
          options: {
            userArguments: '',
            executeParameters: { args: [], stdin },
            compilerOptions: { executorRequest: true },
            filters: { execute: true }
          }
        })
      },
      CLOUD_TIMEOUT_MS,
      signal
    );

    const runtimeMs = Date.now() - started;
    if (!res.ok) {
      throw new Error(`Cloud runner returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as GodboltResponse;
    const stdout = joinLines(data.stdout);
    const runtimeErr = joinLines(data.stderr);
    const compileErr = joinLines(data.buildResult?.stderr);
    const combinedErr = [compileErr, runtimeErr].filter(Boolean).join('\n');
    const exitCode = typeof data.code === 'number' ? data.code : data.didExecute ? 0 : 1;

    return {
      stdout,
      stderr: combinedErr,
      exitCode,
      timedOut: false,
      runtimeMs
    };
  } catch (err) {
    const runtimeMs = Date.now() - started;
    if (err instanceof CloudTimeoutError) {
      return {
        stdout: '',
        stderr: 'Execution timed out after 10s (possible infinite loop).',
        exitCode: 124,
        timedOut: true,
        runtimeMs
      };
    }
    throw err;
  }
}

async function runJsViaWandbox(
  files: Array<{ name: string; content: string }>,
  stdin: string,
  signal?: AbortSignal
): Promise<RunResult> {
  const started = Date.now();
  // Always execute only the active JS file (files[0]) to prevent collisions with other tabs
  const code = files[0]?.content ?? '';

  try {
    const res = await fetchWithTimeout(
      'https://wandbox.org/api/compile.json',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compiler: 'nodejs-20.17.0',
          code,
          stdin
        })
      },
      CLOUD_TIMEOUT_MS,
      signal
    );

    const runtimeMs = Date.now() - started;
    if (!res.ok) {
      throw new Error(`Cloud JS runner returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as WandboxResponse;
    const exitCode = Number.parseInt(data.status ?? '0', 10);
    const timedOut = Boolean(data.signal && /KILL|XCPU|ALRM/i.test(data.signal));
    const stderr = [data.compiler_error, data.program_error].filter(Boolean).join('\n');

    return {
      stdout: data.program_output ?? '',
      stderr: timedOut ? 'Execution timed out (possible infinite loop).' : stderr,
      exitCode: Number.isNaN(exitCode) ? 1 : exitCode,
      timedOut,
      runtimeMs
    };
  } catch (err) {
    const runtimeMs = Date.now() - started;
    if (err instanceof CloudTimeoutError) {
      return {
        stdout: '',
        stderr: 'Execution timed out after 10s (possible infinite loop).',
        exitCode: 124,
        timedOut: true,
        runtimeMs
      };
    }
    throw err;
  }
}

export async function runInCloud(
  language: Exclude<LanguageId, 'web'>,
  files: Array<{ name: string; content: string }>,
  stdin: string,
  signal?: AbortSignal
): Promise<RunResult> {
  if (language === 'javascript') {
    return runJsViaWandbox(files, stdin, signal);
  }
  return runViaGodbolt(language, files, stdin, signal);
}
