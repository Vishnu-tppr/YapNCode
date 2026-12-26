import http from 'node:http';
import { z } from 'zod';
import {
  applyStrictCors,
  generatePairingToken,
  isValidLoopbackHost,
  savePairingConfig,
  timingSafeTokenEqual,
  validateExtensionOrigin,
  type PairingConfig
} from './security.js';
import { WorkspaceJail } from './workspaceFs.js';
import { PistonClient } from './pistonClient.js';
import { openInExternalEditor } from './antigravity.js';
import { runDryRunTrace } from './dryRunTracer.js';

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

const RunSchema = z.object({
  language: z.enum(['python', 'java', 'c', 'cpp', 'javascript']),
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(100).refine((n) => !n.includes('..') && !n.includes('/') && !n.includes('\\'), 'Invalid file name'),
        content: z.string().max(512 * 1024)
      })
    )
    .min(1)
    .max(10),
  entryFile: z.string().min(1).max(100).optional(),
  stdin: z.string().max(128 * 1024).optional()
});

const DryRunSchema = z.object({
  language: z.string().min(1).max(32),
  source: z.string().max(512 * 1024),
  stdin: z.string().max(128 * 1024).optional(),
  mainClass: z.string().min(1).max(100).optional(),
  maxSteps: z.number().int().min(1).max(1000).optional(),
  timeoutMs: z.number().int().min(500).max(15000).optional()
});

const WriteFileSchema = z.object({
  content: z.string().max(512 * 1024),
  baseSha256: z.string().length(64).optional(),
  force: z.boolean().optional()
});

const OpenEditorSchema = z.object({
  fileName: z.string().min(1).max(100),
  editorCommand: z.string().max(400).optional()
});

export interface CompanionServerOptions {
  port: number;
  pairing: PairingConfig;
  configDir?: string;
  workspaceRoot: string;
  pistonClient: PistonClient;
  openEditorFn?: typeof openInExternalEditor;
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function createCompanionServer(opts: CompanionServerOptions): {
  server: http.Server;
  jail: WorkspaceJail;
  getPort: () => number;
} {
  const jail = new WorkspaceJail(opts.workspaceRoot);
  const openFn = opts.openEditorFn ?? openInExternalEditor;
  let boundPort = opts.port;
  const MAX_CONCURRENT_EXECUTIONS = 4;
  let activeExecutions = 0;

  const server = http.createServer(async (req, res) => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : boundPort;

    // 1. Anti-DNS-rebinding Host header check
    if (!isValidLoopbackHost(req.headers.host, activePort)) {
      sendJson(res, 403, { error: 'Forbidden Host header (loopback 127.0.0.1 only)' });
      return;
    }

    // 2. Strict Chrome extension Origin check
    const originCheck = validateExtensionOrigin(req.headers.origin, opts.pairing.allowedExtensionIds);
    if (!originCheck.ok || !originCheck.origin) {
      sendJson(res, 403, { error: originCheck.reason ?? 'Forbidden Origin' });
      return;
    }
    applyStrictCors(res, originCheck.origin);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://127.0.0.1:${activePort}`);
    const pathname = url.pathname;

    // 2.5 Zero-copy local auto-pairing (first-install only; once paired, requires valid token)
    if (req.method === 'POST' && pathname === '/api/pair') {
      if (opts.pairing.allowedExtensionIds.length > 0) {
        const pairTokenHeader = req.headers['x-yapncode-token'];
        const pairProvided = Array.isArray(pairTokenHeader) ? pairTokenHeader[0] : pairTokenHeader;
        if (!timingSafeTokenEqual(pairProvided, opts.pairing.token)) {
          sendJson(res, 403, { error: 'Companion already paired. Present current token or reset pairing.json to re-pair.' });
          return;
        }
      } else if (originCheck.extensionId) {
        opts.pairing.allowedExtensionIds.push(originCheck.extensionId);
        if (opts.configDir) {
          savePairingConfig(opts.pairing, opts.configDir);
        }
      }
      sendJson(res, 200, {
        token: opts.pairing.token,
        pairedExtensionId: originCheck.extensionId
      });
      return;
    }

    // 3. Pairing token check (timing-safe)
    const tokenHeader = req.headers['x-yapncode-token'];
    const providedToken = Array.isArray(tokenHeader) ? tokenHeader[0] : tokenHeader;
    if (!timingSafeTokenEqual(providedToken, opts.pairing.token)) {
      sendJson(res, 401, { error: 'Invalid or missing pairing token' });
      return;
    }

    // Lock first paired extension ID if allowlist was empty
    if (opts.pairing.allowedExtensionIds.length === 0 && originCheck.extensionId) {
      opts.pairing.allowedExtensionIds.push(originCheck.extensionId);
      if (opts.configDir) {
        savePairingConfig(opts.pairing, opts.configDir);
      }
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, workspaceRoot: jail.getRoot() });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/runtimes') {
        const runtimes = await opts.pistonClient.getRuntimes();
        sendJson(res, 200, { runtimes });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/run') {
        if (activeExecutions >= MAX_CONCURRENT_EXECUTIONS) {
          sendJson(res, 429, { error: 'Too many concurrent code runs. Wait for an active run to finish.' });
          return;
        }
        const parsed = RunSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid run request', details: parsed.error.flatten() });
          return;
        }
        const abort = new AbortController();
        res.on('close', () => { if (!res.writableEnded) abort.abort(); });
        activeExecutions++;
        try {
          const result = await opts.pistonClient.execute(parsed.data, abort.signal);
          if (!res.writableEnded) sendJson(res, 200, result);
        } finally {
          activeExecutions = Math.max(0, activeExecutions - 1);
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/dry-run') {
        if (activeExecutions >= MAX_CONCURRENT_EXECUTIONS) {
          sendJson(res, 429, { error: 'Too many concurrent dry-run traces. Wait for an active trace to finish.' });
          return;
        }
        const parsed = DryRunSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid dry-run request', details: parsed.error.flatten() });
          return;
        }
        const abort = new AbortController();
        res.on('close', () => { if (!res.writableEnded) abort.abort(); });
        activeExecutions++;
        try {
          const result = await runDryRunTrace({ ...parsed.data, signal: abort.signal });
          if (!res.writableEnded) sendJson(res, 200, result);
        } finally {
          activeExecutions = Math.max(0, activeExecutions - 1);
        }
        return;
      }

      const listMatch = /^\/api\/workspace\/([^/]+)\/files$/.exec(pathname);
      if (req.method === 'GET' && listMatch) {
        const videoId = decodeURIComponent(listMatch[1]);
        const files = jail.listFiles(videoId);
        sendJson(res, 200, { videoId, files });
        return;
      }

      const fileMatch = /^\/api\/workspace\/([^/]+)\/files\/([^/]+)$/.exec(pathname);
      if (req.method === 'PUT' && fileMatch) {
        const videoId = decodeURIComponent(fileMatch[1]);
        const fileName = decodeURIComponent(fileMatch[2]);
        const parsed = WriteFileSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid file write payload' });
          return;
        }
        const writeResult = jail.writeFileWithConflictCheck(
          videoId,
          fileName,
          parsed.data.content,
          parsed.data.baseSha256,
          parsed.data.force ?? false
        );
        if (writeResult.status === 'conflict') {
          sendJson(res, 409, writeResult);
          return;
        }
        sendJson(res, 200, writeResult);
        return;
      }

      const openMatch = /^\/api\/workspace\/([^/]+)\/open-editor$/.exec(pathname);
      if (req.method === 'POST' && openMatch) {
        const videoId = decodeURIComponent(openMatch[1]);
        const parsed = OpenEditorSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid open-editor payload' });
          return;
        }
        const workspaceDir = jail.resolveVideoDir(videoId);
        const targetPath = jail.resolveFilePath(videoId, parsed.data.fileName);
        const launched = openFn({
          editorCommand: parsed.data.editorCommand,
          workspaceDir,
          targetPath
        });
        sendJson(res, 200, launched);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/token/rotate') {
        opts.pairing.token = generatePairingToken();
        opts.pairing.createdAt = new Date().toISOString();
        if (opts.configDir) {
          savePairingConfig(opts.pairing, opts.configDir);
        }
        sendJson(res, 200, { token: opts.pairing.token });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      const status = /payload too large/i.test(msg)
        ? 413
        : err instanceof URIError || /invalid|unsafe|escapes|disallowed|forbidden|not found|binary|executable/i.test(msg)
          ? 400
          : 500;
      if (!res.writableEnded) sendJson(res, status, { error: msg });
    }
  });

  server.on('listening', () => {
    const addr = server.address();
    if (typeof addr === 'object' && addr) {
      boundPort = addr.port;
    }
  });

  return { server, jail, getPort: () => boundPort };
}
