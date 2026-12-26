export interface PistonExecuteRequest {
  language: 'python' | 'java' | 'c' | 'cpp' | 'javascript';
  files: Array<{ name: string; content: string }>;
  entryFile?: string;
  stdin?: string;
}

export interface PistonExecuteResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  runtimeMs: number;
  language: string;
  version: string;
  compileStderr?: string;
}

interface LanguagePin {
  pistonLanguage: string;
  version: string;
}

export const PISTON_LANGUAGE_PINS: Record<PistonExecuteRequest['language'], LanguagePin> = {
  python: { pistonLanguage: 'python', version: '3.12.0' },
  java: { pistonLanguage: 'java', version: '15.0.2' },
  c: { pistonLanguage: 'c', version: '10.2.0' },
  cpp: { pistonLanguage: 'c++', version: '10.2.0' },
  javascript: { pistonLanguage: 'javascript', version: '20.11.1' }
};

export interface PistonFetcher {
  (url: string, init?: RequestInit): Promise<Response>;
}

export class PistonClient {
  private readonly baseUrl: string;
  private readonly fetcher: PistonFetcher;

  constructor(baseUrl = 'http://127.0.0.1:2000', fetcher: PistonFetcher = fetch) {
    const parsed = new URL(baseUrl);
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new Error('PistonClient only allows loopback 127.0.0.1 / localhost URLs');
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetcher = fetcher;
  }

  async getRuntimes(): Promise<Array<{ language: string; version: string; aliases: string[] }>> {
    const res = await this.fetcher(`${this.baseUrl}/api/v2/runtimes`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`Piston runtimes error: HTTP ${res.status}`);
    }
    return (await res.json()) as Array<{ language: string; version: string; aliases: string[] }>;
  }

  async execute(req: PistonExecuteRequest, signal?: AbortSignal): Promise<PistonExecuteResult> {
    const pin = PISTON_LANGUAGE_PINS[req.language];
    const start = Date.now();

    // Ensure the requested active entryFile is strictly index 0 so Piston executes it
    let orderedFiles = req.files;
    if (req.entryFile) {
      const idx = req.files.findIndex((f) => f.name === req.entryFile);
      if (idx === -1) {
        throw new Error(`Entry file '${req.entryFile}' not found in submitted files`);
      }
      if (idx > 0) {
        orderedFiles = [req.files[idx], ...req.files.filter((_, i) => i !== idx)];
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let res: Response;
    try {
      res = await this.fetcher(`${this.baseUrl}/api/v2/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          language: pin.pistonLanguage,
          version: pin.version,
          files: orderedFiles,
          stdin: req.stdin ?? '',
          compile_timeout: 10000,
          run_timeout: 3000
        })
      });
    } catch (err) {
      if (controller.signal.aborted && !signal?.aborted) {
        return {
          stdout: '',
          stderr: 'Execution timed out (15s limit)',
          exitCode: 124,
          runtimeMs: Date.now() - start,
          timedOut: true,
          language: pin.pistonLanguage,
          version: pin.version
        };
      }
      throw err;
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
    const runtimeMs = Date.now() - start;

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Piston execute error: HTTP ${res.status} ${text.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      language: string;
      version: string;
      compile?: { stdout?: string; stderr?: string; code?: number; signal?: string | null; status?: string };
      run: { stdout?: string; stderr?: string; code?: number; signal?: string | null; status?: string };
    };

    const compileFailed = Boolean(data.compile && data.compile.code !== 0);
    if (compileFailed && data.compile) {
      const timedOut = data.compile.status === 'TO' || data.compile.signal === 'SIGKILL';
      return {
        stdout: data.compile.stdout ?? '',
        stderr: data.compile.stderr ?? 'Compilation failed.',
        compileStderr: data.compile.stderr ?? '',
        exitCode: data.compile.code ?? 1,
        timedOut,
        runtimeMs,
        language: data.language,
        version: data.version
      };
    }

    const isTimeout =
      data.run.status === 'TO' ||
      (data.run.stderr ?? '').toLowerCase().includes('time limit') ||
      (data.run.signal === 'SIGKILL' && !data.run.status);

    const killedBySignal = !isTimeout && data.run.signal === 'SIGKILL';

    return {
      stdout: data.run.stdout ?? '',
      stderr: isTimeout
        ? 'Execution timed out (3s limit). Check for infinite loops or blocking input.'
        : killedBySignal
          ? data.run.stderr || 'Process terminated by SIGKILL (possible memory limit exceeded).'
          : data.run.stderr ?? '',
      exitCode: isTimeout ? 124 : (data.run.code ?? (killedBySignal ? 137 : 0)),
      timedOut: isTimeout,
      runtimeMs,
      language: data.language,
      version: data.version
    };
  }
}
