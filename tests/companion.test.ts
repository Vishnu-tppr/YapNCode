import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCompanionServer } from '../companion/src/server.js';
import { PistonClient } from '../companion/src/pistonClient.js';
import { generatePairingToken } from '../companion/src/security.js';
import { JAVA_SAMPLE_CODE } from '../extension/src/shared/languages.js';

const VALID_EXT_ORIGIN = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('Companion Execution & Two-Way Sync', () => {
  let tmpDir: string;
  let token: string;
  let port: number;
  let closeServer: () => Promise<void>;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapncode-comp-'));
    token = generatePairingToken();

    // Local mock Piston fetcher simulating exact Piston v2 API responses
    const mockPistonFetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.endsWith('/api/v2/runtimes')) {
        return new Response(
          JSON.stringify([
            { language: 'java', version: '15.0.2', aliases: [] },
            { language: 'python', version: '3.12.0', aliases: ['py'] }
          ]),
          { status: 200 }
        );
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        language: string;
        version: string;
        files: Array<{ name: string; content: string }>;
      };
      const code = body.files[0]?.content ?? '';
      if (code.includes('while (true)') || code.includes('while(true)')) {
        return new Response(
          JSON.stringify({
            language: body.language,
            version: body.version,
            run: { stdout: '', stderr: '', code: null, signal: 'SIGKILL', status: 'TO' }
          }),
          { status: 200 }
        );
      }
      if (code.includes('ITS SIMPLE')) {
        const expected = [...'ITS SIMPLE'].map((c) => `${c} ${c.charCodeAt(0)}`).join('\n') + '\n';
        return new Response(
          JSON.stringify({
            language: body.language,
            version: body.version,
            run: { stdout: expected, stderr: '', code: 0, signal: null }
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          language: body.language,
          version: body.version,
          run: { stdout: 'ok\n', stderr: '', code: 0, signal: null }
        }),
        { status: 200 }
      );
    };

    const pistonClient = new PistonClient('http://127.0.0.1:2000', mockPistonFetcher);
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

  it('executes the sample Java "ITS SIMPLE" program and prints all 10 ASCII codes with exit code 0', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/run`, {
      method: 'POST',
      headers: {
        Origin: VALID_EXT_ORIGIN,
        'X-YapNCode-Token': token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        language: 'java',
        files: [{ name: 'Main.java', content: JAVA_SAMPLE_CODE }],
        stdin: ''
      })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { stdout: string; exitCode: number; timedOut: boolean };
    expect(data.exitCode).toBe(0);
    expect(data.timedOut).toBe(false);
    const lines = data.stdout.trimEnd().split('\n');
    expect(lines).toEqual([
      'I 73',
      'T 84',
      'S 83',
      '  32',
      'S 83',
      'I 73',
      'M 77',
      'P 80',
      'L 76',
      'E 69'
    ]);
  });

  it('detects infinite loop timeouts cleanly with exit code 124 and timeout message', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/run`, {
      method: 'POST',
      headers: {
        Origin: VALID_EXT_ORIGIN,
        'X-YapNCode-Token': token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        language: 'java',
        files: [{ name: 'Main.java', content: 'public class Main { public static void main(String[] a){ while(true){} } }' }]
      })
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { stderr: string; exitCode: number; timedOut: boolean };
    expect(data.timedOut).toBe(true);
    expect(data.exitCode).toBe(124);
    expect(data.stderr.toLowerCase()).toContain('timed out');
  });

  it('supports two-way workspace sync and returns HTTP 409 Conflict when modified externally on disk', async () => {
    const headers = {
      Origin: VALID_EXT_ORIGIN,
      'X-YapNCode-Token': token,
      'Content-Type': 'application/json'
    };

    // Initial write from editor
    const w1 = await fetch(`http://127.0.0.1:${port}/api/workspace/7f02mLx9TpA/files/Main.java`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ content: 'class Main { /* v1 */ }' })
    });
    expect(w1.status).toBe(200);
    const d1 = (await w1.json()) as { sha256: string };

    // Simulate external edit in Antigravity IDE directly on disk
    fs.writeFileSync(path.join(tmpDir, '7f02mLx9TpA', 'Main.java'), 'class Main { /* edited in Antigravity */ }');

    // Second write from editor using stale baseSha256 triggers 409 Conflict
    const w2 = await fetch(`http://127.0.0.1:${port}/api/workspace/7f02mLx9TpA/files/Main.java`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ content: 'class Main { /* v2 in Chrome */ }', baseSha256: d1.sha256 })
    });
    expect(w2.status).toBe(409);
    const conflict = (await w2.json()) as { status: string; diskContent: string };
    expect(conflict.status).toBe('conflict');
    expect(conflict.diskContent).toContain('edited in Antigravity');

    // Force overwrite resolves conflict cleanly
    const w3 = await fetch(`http://127.0.0.1:${port}/api/workspace/7f02mLx9TpA/files/Main.java`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ content: 'class Main { /* v2 in Chrome */ }', force: true })
    });
    expect(w3.status).toBe(200);
  });
});
