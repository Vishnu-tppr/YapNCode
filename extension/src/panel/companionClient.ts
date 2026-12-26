import type { YapNCodeSettings, LanguageId, RunResult } from '../shared/types';

export interface CompanionDiskFile {
  name: string;
  content: string;
  sha256: string;
  mtimeMs: number;
}

export interface CompanionWriteResponse {
  status: 'written' | 'conflict';
  sha256: string;
  mtimeMs: number;
  diskContent?: string;
  diskSha256?: string;
}

export interface CompanionDryRunStep {
  step: number;
  line: number;
  code: string;
  method: string;
  className: string;
  vars: Record<string, string>;
  changedVars: string[];
  outputSoFar: string;
}

export interface CompanionDryRunResponse {
  supported: boolean;
  steps: CompanionDryRunStep[];
  finalOutput: string;
  stderr: string;
  exitCode: number;
  truncated: boolean;
}

export class CompanionHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export class CompanionClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(settings: Pick<YapNCodeSettings, 'companionPort' | 'pairingToken'>) {
    this.baseUrl = `http://127.0.0.1:${settings.companionPort}`;
    this.token = settings.pairingToken;
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'X-YapNCode-Token': this.token
    };
  }

  async autoPair(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!res.ok || !data.token) {
      throw new CompanionHttpError(
        data.error || `Auto-pairing failed (HTTP ${res.status})`,
        res.status
      );
    }
    return data.token;
  }

  async health(): Promise<{ ok: boolean; workspaceRoot: string }> {
    const res = await fetch(`${this.baseUrl}/api/health`, { headers: this.headers() });
    if (!res.ok) throw new CompanionHttpError(`Companion health failed (HTTP ${res.status})`, res.status);
    return (await res.json()) as { ok: boolean; workspaceRoot: string };
  }

  async runCode(
    language: Exclude<LanguageId, 'web'>,
    files: Array<{ name: string; content: string }>,
    stdin: string,
    opts?: { entryFile?: string; signal?: AbortSignal }
  ): Promise<RunResult> {
    const res = await fetch(`${this.baseUrl}/api/run`, {
      method: 'POST',
      headers: this.headers(),
      signal: opts?.signal,
      body: JSON.stringify({
        language,
        files,
        stdin,
        entryFile: opts?.entryFile
      })
    });
    const data = (await res.json().catch(() => ({}))) as RunResult & { error?: string };
    if (!res.ok) {
      throw new CompanionHttpError(data.error || `Execution failed (HTTP ${res.status})`, res.status);
    }
    return data;
  }

  async dryRunCode(
    language: LanguageId,
    source: string,
    stdin: string,
    opts?: { mainClass?: string; maxSteps?: number; timeoutMs?: number; signal?: AbortSignal }
  ): Promise<CompanionDryRunResponse> {
    const res = await fetch(`${this.baseUrl}/api/dry-run`, {
      method: 'POST',
      headers: this.headers(),
      signal: opts?.signal,
      body: JSON.stringify({
        language,
        source,
        stdin,
        mainClass: opts?.mainClass,
        maxSteps: opts?.maxSteps,
        timeoutMs: opts?.timeoutMs
      })
    });
    const data = (await res.json().catch(() => ({}))) as CompanionDryRunResponse & { error?: string };
    if (!res.ok) {
      throw new CompanionHttpError(data.error || `Dry run failed (HTTP ${res.status})`, res.status);
    }
    return data;
  }

  async listWorkspaceFiles(videoId: string): Promise<CompanionDiskFile[]> {
    const res = await fetch(`${this.baseUrl}/api/workspace/${encodeURIComponent(videoId)}/files`, {
      headers: this.headers()
    });
    if (!res.ok) throw new CompanionHttpError(`List workspace failed (HTTP ${res.status})`, res.status);
    const data = (await res.json()) as { files: CompanionDiskFile[] };
    return data.files;
  }

  async writeWorkspaceFile(
    videoId: string,
    fileName: string,
    content: string,
    baseSha256?: string,
    force = false
  ): Promise<CompanionWriteResponse> {
    const res = await fetch(
      `${this.baseUrl}/api/workspace/${encodeURIComponent(videoId)}/files/${encodeURIComponent(fileName)}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({ content, baseSha256, force })
      }
    );
    const data = (await res.json().catch(() => ({}))) as CompanionWriteResponse & { error?: string };
    if (res.status === 409) {
      return { ...data, status: 'conflict' };
    }
    if (!res.ok) {
      throw new CompanionHttpError(data.error || `Sync write failed (HTTP ${res.status})`, res.status);
    }
    return data;
  }

  async openInAntigravity(videoId: string, fileName: string, editorCommand?: string): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/api/workspace/${encodeURIComponent(videoId)}/open-editor`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ fileName, editorCommand })
      }
    );
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new CompanionHttpError(
        data.error || `Could not open external editor (HTTP ${res.status})`,
        res.status
      );
    }
  }
}
