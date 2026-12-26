import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ALLOWED_EXTENSIONS = new Set([
  '.java',
  '.py',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.js',
  '.mjs',
  '.html',
  '.css',
  '.json',
  '.txt',
  '.md'
]);

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const SAFE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const SAFE_FILENAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

export interface DiskFileEntry {
  name: string;
  content: string;
  sha256: string;
  mtimeMs: number;
}

export interface SyncWriteResult {
  status: 'written' | 'conflict';
  sha256: string;
  mtimeMs: number;
  diskContent?: string;
  diskSha256?: string;
}

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function assertSafeVideoId(videoId: string): string {
  if (!SAFE_VIDEO_ID_RE.test(videoId)) {
    throw new Error('Invalid videoId format');
  }
  return videoId;
}

export function assertSafeFileName(fileName: string): string {
  if (
    !SAFE_FILENAME_RE.test(fileName) ||
    fileName.includes('..') ||
    fileName.endsWith('.') ||
    fileName.endsWith(' ') ||
    WINDOWS_RESERVED_NAMES.test(fileName)
  ) {
    throw new Error('Invalid or unsafe filename');
  }
  const ext = path.extname(fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Disallowed file extension: ${ext || '(none)'}`);
  }
  return fileName;
}

export class WorkspaceJail {
  private readonly realRoot: string;

  constructor(workspaceRoot: string) {
    fs.mkdirSync(workspaceRoot, { recursive: true });
    this.realRoot = fs.realpathSync(workspaceRoot);
  }

  getRoot(): string {
    return this.realRoot;
  }

  private assertInsideRoot(candidatePath: string): void {
    const normalizedRoot = process.platform === 'win32' ? this.realRoot.toLowerCase() : this.realRoot;
    const normalizedCandidate = process.platform === 'win32' ? candidatePath.toLowerCase() : candidatePath;
    if (
      normalizedCandidate !== normalizedRoot &&
      !normalizedCandidate.startsWith(normalizedRoot + path.sep)
    ) {
      throw new Error('Path escapes workspace jail');
    }
  }

  resolveVideoDir(videoId: string): string {
    const safeId = assertSafeVideoId(videoId);
    const dir = path.resolve(this.realRoot, safeId);
    this.assertInsideRoot(dir);
    fs.mkdirSync(dir, { recursive: true });
    const lstat = fs.lstatSync(dir);
    if (lstat.isSymbolicLink()) {
      throw new Error('Symbolic links are not permitted in workspace');
    }
    const realDir = fs.realpathSync(dir);
    this.assertInsideRoot(realDir);
    return realDir;
  }

  resolveFilePath(videoId: string, fileName: string): string {
    const videoDir = this.resolveVideoDir(videoId);
    const safeName = assertSafeFileName(fileName);
    const candidate = path.resolve(videoDir, safeName);
    this.assertInsideRoot(candidate);
    if (fs.existsSync(candidate)) {
      const lstat = fs.lstatSync(candidate);
      if (lstat.isSymbolicLink()) {
        throw new Error('Symbolic links are not permitted in workspace');
      }
      const realTarget = fs.realpathSync(candidate);
      this.assertInsideRoot(realTarget);
      return realTarget;
    }
    return candidate;
  }

  listFiles(videoId: string): DiskFileEntry[] {
    const dir = this.resolveVideoDir(videoId);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const result: DiskFileEntry[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue;
      try {
        const safeName = assertSafeFileName(entry.name);
        const full = this.resolveFilePath(videoId, safeName);
        const content = fs.readFileSync(full, 'utf8');
        const stat = fs.statSync(full);
        result.push({
          name: safeName,
          content,
          sha256: sha256Hex(content),
          mtimeMs: stat.mtimeMs
        });
      } catch {
        // Ignore disallowed or non-workspace files silently
      }
    }
    return result;
  }

  writeFileWithConflictCheck(
    videoId: string,
    fileName: string,
    content: string,
    baseSha256?: string,
    force = false
  ): SyncWriteResult {
    const targetPath = this.resolveFilePath(videoId, fileName);
    const incomingSha = sha256Hex(content);

    if (fs.existsSync(targetPath) && !force) {
      const diskContent = fs.readFileSync(targetPath, 'utf8');
      const diskSha = sha256Hex(diskContent);
      if (baseSha256 && diskSha !== baseSha256 && diskSha !== incomingSha) {
        const stat = fs.statSync(targetPath);
        return {
          status: 'conflict',
          sha256: diskSha,
          mtimeMs: stat.mtimeMs,
          diskContent,
          diskSha256: diskSha
        };
      }
    }

    const tempPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tempPath, content, 'utf8');
    fs.renameSync(tempPath, targetPath);
    const stat = fs.statSync(targetPath);
    return {
      status: 'written',
      sha256: incomingSha,
      mtimeMs: stat.mtimeMs
    };
  }
}
