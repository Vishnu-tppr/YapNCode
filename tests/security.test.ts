import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCompanionServer } from '../companion/src/server.js';
import { PistonClient } from '../companion/src/pistonClient.js';
import { generatePairingToken } from '../companion/src/security.js';
import { validateEditorExecutable } from '../companion/src/antigravity.js';
import { WorkspaceJail } from '../companion/src/workspaceFs.js';
import { runDryRunTrace } from '../companion/src/dryRunTracer.js';

const VALID_EXT_ORIGIN = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_EXT_ORIGIN = 'chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

describe('Companion Security Hardening', () => {
  let tmpDir: string;
  let token: string;
  let port: number;
  let closeServer: () => Promise<void>;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapncode-sec-'));
    token = generatePairingToken();
    const pistonClient = new PistonClient('http://127.0.0.1:2000', async () =>
      new Response(JSON.stringify([]), { status: 200 })
    );
    const { server, getPort } = createCompanionServer({
      port: 0,
      pairing: { token, allowedExtensionIds: [], createdAt: new Date().toISOString() },
      workspaceRoot: tmpDir,
      pistonClient
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = getPort();
    closeServer = () => new Promise((resolve) => server.close(() => resolve()));
  });

  afterEach(async () => {
    await closeServer();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects requests without chrome-extension Origin header (403)', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { 'X-YapNCode-Token': token }
    });
    expect(res.status).toBe(403);
  });

  it('rejects requests from web origins like https://evil.example (403)', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: 'https://evil.example', 'X-YapNCode-Token': token }
    });
    expect(res.status).toBe(403);
  });

  it('rejects missing or invalid pairing token (401)', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: VALID_EXT_ORIGIN, 'X-YapNCode-Token': 'wrong-token' }
    });
    expect(res.status).toBe(401);
  });

  it('auto-pairs first chrome-extension origin via POST /api/pair and blocks web & second extension origins (403)', async () => {
    const webPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' }
    });
    expect(webPair.status).toBe(403);

    const firstPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN }
    });
    expect(firstPair.status).toBe(200);
    const body = (await firstPair.json()) as { token: string };
    expect(body.token).toBe(token);

    const secondPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: OTHER_EXT_ORIGIN }
    });
    expect(secondPair.status).toBe(403);
  });

  it('locks to the first paired extension ID and rejects a second extension ID (403)', async () => {
    const first = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: VALID_EXT_ORIGIN, 'X-YapNCode-Token': token }
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('access-control-allow-origin')).toBe(VALID_EXT_ORIGIN);

    const second = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: OTHER_EXT_ORIGIN, 'X-YapNCode-Token': token }
    });
    expect(second.status).toBe(403);
  });

  it('blocks path traversal, Windows reserved names, disallowed extensions, and symlinks in WorkspaceJail', () => {
    const jail = new WorkspaceJail(tmpDir);
    expect(() => jail.resolveFilePath('7f02mLx9TpA', '../escape.java')).toThrow();
    expect(() => jail.resolveFilePath('7f02mLx9TpA', 'CON.java')).toThrow();
    expect(() => jail.resolveFilePath('7f02mLx9TpA', 'malware.exe')).toThrow();
    expect(() => jail.resolveFilePath('../outside', 'Main.java')).toThrow();

    // Symlink escape check
    const outsideFile = path.join(os.tmpdir(), `outside-${Date.now()}.java`);
    fs.writeFileSync(outsideFile, 'secret');
    const vidDir = jail.resolveVideoDir('7f02mLx9TpA');
    const symPath = path.join(vidDir, 'Link.java');
    try {
      fs.symlinkSync(outsideFile, symPath);
      expect(() => jail.resolveFilePath('7f02mLx9TpA', 'Link.java')).toThrow(/Symbolic links/i);
    } finally {
      fs.rmSync(outsideFile, { force: true });
    }
  });

  it('blocks shell metacharacters and non-existent executables in validateEditorExecutable', () => {
    expect(() => validateEditorExecutable('antigravity.exe; calc.exe')).toThrow(/forbidden shell/i);
    expect(() => validateEditorExecutable('/nonexistent/antigravity-binary')).toThrow(/not found/i);
  });

  it('blocks non-allowlisted real executables in validateEditorExecutable (F1)', () => {
    const fakeShell = path.join(tmpDir, process.platform === 'win32' ? 'cmd.exe' : 'sh');
    fs.writeFileSync(fakeShell, '#!/bin/sh\nexit 0\n');
    expect(() => validateEditorExecutable(fakeShell)).toThrow(/Disallowed editor binary/i);

    const fakeCode = path.join(tmpDir, process.platform === 'win32' ? 'code.exe' : 'code');
    fs.writeFileSync(fakeCode, '#!/bin/sh\nexit 0\n');
    expect(validateEditorExecutable(fakeCode)).toBe(fs.realpathSync(fakeCode));
  });

  it('refuses unauthenticated POST /api/pair after pairing and after token rotation (F3)', async () => {
    const firstPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN }
    });
    expect(firstPair.status).toBe(200);

    // Unauthenticated re-pair from same extension must be rejected (403)
    const unauthRepair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN }
    });
    expect(unauthRepair.status).toBe(403);

    // Rotate token
    const rot = await fetch(`http://127.0.0.1:${port}/api/token/rotate`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN, 'X-YapNCode-Token': token }
    });
    expect(rot.status).toBe(200);
    const { token: newToken } = (await rot.json()) as { token: string };
    expect(newToken).not.toBe(token);

    // Old token cannot re-fetch new token via /api/pair
    const oldTokenPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN, 'X-YapNCode-Token': token }
    });
    expect(oldTokenPair.status).toBe(403);

    // Current valid token succeeds
    const validPair = await fetch(`http://127.0.0.1:${port}/api/pair`, {
      method: 'POST',
      headers: { Origin: VALID_EXT_ORIGIN, 'X-YapNCode-Token': newToken }
    });
    expect(validPair.status).toBe(200);
  });

  it('caps concurrent /api/run executions and returns 429 when saturated (F6)', async () => {
    let releaseRuns!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRuns = resolve;
    });
    const slowPiston = new PistonClient('http://127.0.0.1:2000', async () => {
      await gate;
      return new Response(JSON.stringify({ language: 'python', version: '3.12', run: { stdout: 'ok', stderr: '', code: 0 } }), { status: 200 });
    });
    const slowSrv = createCompanionServer({
      port: 0,
      pairing: { token, allowedExtensionIds: [], createdAt: new Date().toISOString() },
      workspaceRoot: tmpDir,
      pistonClient: slowPiston
    });
    await new Promise<void>((resolve) => slowSrv.server.listen(0, '127.0.0.1', resolve));
    const slowPort = slowSrv.getPort();
    try {
      const payload = JSON.stringify({
        language: 'python',
        files: [{ name: 'main.py', content: 'print(1)' }],
        stdin: ''
      });
      const headers = {
        Origin: VALID_EXT_ORIGIN,
        'X-YapNCode-Token': token,
        'Content-Type': 'application/json'
      };
      const inflight = Array.from({ length: 4 }, () =>
        fetch(`http://127.0.0.1:${slowPort}/api/run`, { method: 'POST', headers, body: payload })
      );
      // Give the 4 requests a tick to enter activeExecutions
      await new Promise((r) => setTimeout(r, 40));
      const fifth = await fetch(`http://127.0.0.1:${slowPort}/api/run`, { method: 'POST', headers, body: payload });
      expect(fifth.status).toBe(429);
      releaseRuns();
      const results = await Promise.all(inflight);
      expect(results.every((r) => r.status === 200)).toBe(true);
    } finally {
      releaseRuns();
      await new Promise<void>((resolve) => slowSrv.server.close(() => resolve()));
    }
  });

  it('strips host secret environment variables in C/C++ dry-run tracer (F2)', async () => {
    const prevSecret = process.env.YAPNCODE_TEST_SECRET;
    process.env.YAPNCODE_TEST_SECRET = 'SUPER_SECRET_TOKEN_123';
    try {
      const code = [
        '#include <stdio.h>',
        '#include <stdlib.h>',
        'int main(void) {',
        '  const char *v = getenv("YAPNCODE_TEST_SECRET");',
        '  printf("%s\\n", v ? v : "REDACTED");',
        '  return 0;',
        '}'
      ].join('\n');

      const res = await runDryRunTrace({ language: 'c', source: code, stdin: '', maxSteps: 50, timeoutMs: 5000 });
      expect(res.supported).toBe(true);
      expect(res.exitCode).toBe(0);
      expect(res.finalOutput.trim()).toBe('REDACTED');
    } finally {
      if (prevSecret === undefined) delete process.env.YAPNCODE_TEST_SECRET;
      else process.env.YAPNCODE_TEST_SECRET = prevSecret;
    }
  });
});
