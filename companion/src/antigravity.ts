import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface OpenEditorOptions {
  editorCommand?: string;
  targetPath: string;
  workspaceDir: string;
}

export function getDefaultAntigravityPath(): string {
  if (process.platform === 'win32') {
    const candidates: string[] = [];
    if (process.env.LOCALAPPDATA) {
      candidates.push(
        path.join(process.env.LOCALAPPDATA, 'Programs', 'Antigravity', 'Antigravity.exe'),
        path.join(process.env.LOCALAPPDATA, 'Programs', 'Google Antigravity', 'Antigravity.exe'),
        path.join(process.env.LOCALAPPDATA, 'Antigravity', 'Antigravity.exe')
      );
    }
    if (process.env.ProgramFiles) {
      candidates.push(
        path.join(process.env.ProgramFiles, 'Antigravity', 'Antigravity.exe'),
        path.join(process.env.ProgramFiles, 'Google', 'Antigravity', 'Antigravity.exe')
      );
    }
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return candidates[0] ?? 'C:\\Program Files\\Antigravity\\Antigravity.exe';
  }
  if (process.platform === 'darwin') {
    return '/Applications/Antigravity.app/Contents/MacOS/Antigravity';
  }
  return '/usr/bin/antigravity';
}

export const ALLOWED_EDITOR_BASENAMES = new Set([
  'antigravity',
  'antigravity.exe',
  'code',
  'code.exe',
  'code-insiders',
  'code-insiders.exe',
  'cursor',
  'cursor.exe',
  'windsurf',
  'windsurf.exe',
  'codium',
  'codium.exe',
  'subl',
  'subl.exe',
  'sublime_text',
  'sublime_text.exe',
  'idea',
  'idea.exe',
  'idea64',
  'idea64.exe',
  'pycharm',
  'pycharm.exe',
  'pycharm64',
  'pycharm64.exe',
  'zed',
  'zed.exe'
]);

export function validateEditorExecutable(exePath: string): string {
  const trimmed = exePath.trim();
  if (!trimmed) {
    throw new Error('Editor executable path is empty');
  }
  if (/[;&|`$<>]/.test(trimmed)) {
    throw new Error('Editor executable path contains forbidden shell characters');
  }
  if (process.platform === 'win32') {
    const lower = trimmed.toLowerCase();
    if (!lower.endsWith('.exe')) {
      throw new Error('On Windows, editor command must point directly to an .exe binary (not .cmd/.bat)');
    }
  }
  if (!fs.existsSync(trimmed)) {
    throw new Error(`Editor executable not found at: ${trimmed}`);
  }
  const realExe = fs.realpathSync(trimmed);
  const stat = fs.statSync(realExe);
  if (!stat.isFile()) {
    throw new Error('Editor path must be a regular executable file');
  }
  const baseName = path.basename(realExe).toLowerCase();
  if (!ALLOWED_EDITOR_BASENAMES.has(baseName)) {
    throw new Error(`Disallowed editor binary "${baseName}". Allowed editors: Antigravity, VS Code, Cursor, Windsurf, VSCodium, Sublime, IntelliJ, PyCharm, Zed.`);
  }
  return realExe;
}

export function openInExternalEditor(options: OpenEditorOptions): { launched: boolean; executable: string } {
  const candidate = options.editorCommand?.trim() || getDefaultAntigravityPath();
  const realExe = validateEditorExecutable(candidate);

  // Disable shell execution to prevent Windows cmd.exe metacharacter injection
  const child = spawn(realExe, [options.workspaceDir, options.targetPath], {
    shell: false,
    detached: true,
    windowsHide: true,
    stdio: 'ignore'
  });
  child.unref();

  return { launched: true, executable: realExe };
}
