import { describe, expect, it, vi } from 'vitest';
import { runDryRunTrace } from '../companion/src/dryRunTracer';
import { PistonClient } from '../companion/src/pistonClient';
import { languageIdForFile, monacoLanguageForFile } from '../extension/src/shared/languages';
import { detectStdinRequirement, isStdinEofError } from '../extension/src/panel/stdinDetector';

describe('Multi-file & multi-language switching fixes', () => {
  it('switches cleanly between two Java files in Dry Run even with mismatched tab mainClass and caches compilation', async () => {
    const fileA = `public class Main {\n  public static void main(String[] args) {\n    int x = 10;\n    System.out.println("FILE_A:" + x);\n  }\n}\n`;
    const fileB = `public class Upper {\n  public static void main(String[] args) {\n    String s = "hello";\n    System.out.println("FILE_B:" + s.toUpperCase());\n  }\n}\n`;

    const resA = await runDryRunTrace({
      language: 'java',
      source: fileA,
      stdin: '',
      mainClass: 'Main'
    });
    expect(resA.supported).toBe(true);
    expect(resA.exitCode).toBe(0);
    expect(resA.finalOutput.trim()).toBe('FILE_A:10');

    // Simulate switching to second tab whose tab name still says Main.java while class is Upper
    const t0 = Date.now();
    const resB = await runDryRunTrace({
      language: 'java',
      source: fileB,
      stdin: '',
      mainClass: 'Main'
    });
    const coldMs = Date.now() - t0;
    expect(resB.supported).toBe(true);
    expect(resB.exitCode).toBe(0);
    expect(resB.finalOutput.trim()).toBe('FILE_B:HELLO');

    // Second run of unchanged fileB hits SHA-256 .class cache
    const t1 = Date.now();
    const resBCached = await runDryRunTrace({
      language: 'java',
      source: fileB,
      stdin: '',
      mainClass: 'Upper'
    });
    const warmMs = Date.now() - t1;
    expect(resBCached.exitCode).toBe(0);
    expect(resBCached.finalOutput.trim()).toBe('FILE_B:HELLO');
    expect(warmMs).toBeLessThanOrEqual(coldMs + 1500);
  }, 30_000);

  it('switches cleanly between two Python files in Dry Run', async () => {
    const pyA = `a = 3\nprint("PY_A", a * 2)\n`;
    const pyB = `b = 7\nprint("PY_B", b + 1)\n`;

    const resA = await runDryRunTrace({ language: 'python', source: pyA, stdin: '' });
    expect(resA.exitCode).toBe(0);
    expect(resA.finalOutput.trim()).toBe('PY_A 6');

    const resB = await runDryRunTrace({ language: 'python', source: pyB, stdin: '' });
    expect(resB.exitCode).toBe(0);
    expect(resB.finalOutput.trim()).toBe('PY_B 8');
  }, 15_000);

  it('orders entryFile first when calling PistonClient.execute', async () => {
    const capturedFiles: string[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { files?: Array<{ name: string; content: string }> };
      capturedFiles.push(...(parsed.files ?? []).map((f) => f.name));
      return new Response(
        JSON.stringify({ run: { stdout: 'OK', stderr: '', code: 0, signal: null } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const client = new PistonClient('http://127.0.0.1:2000');
      const res = await client.execute({
        language: 'java',
        entryFile: 'Second.java',
        files: [
          { name: 'Main.java', content: 'public class Main {}' },
          { name: 'Second.java', content: 'public class Second {}' }
        ],
        stdin: ''
      });
      expect(res.stdout).toBe('OK');
      expect(capturedFiles).toEqual(['Second.java', 'Main.java']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps web script.js in web mode and maps .cc/.ts/.md extensions properly', () => {
    expect(languageIdForFile('script.js', 'web')).toBe('web');
    expect(languageIdForFile('script.js', 'javascript')).toBe('web');
    expect(languageIdForFile('main.js', 'javascript')).toBe('javascript');
    expect(languageIdForFile('solution.cc', 'java')).toBe('cpp');
    expect(monacoLanguageForFile('solution.cc', 'plaintext')).toBe('cpp');
    expect(monacoLanguageForFile('notes.md', 'java')).toBe('markdown');
  });

  it('ignores comments/string literals and main(String args[]) in stdinDetector', () => {
    const printedOnly = `public class Main {\n  public static void main(String[] args) {\n    System.out.println("Scanner(System.in)");\n  }\n}`;
    expect(detectStdinRequirement(printedOnly, 'java').needsInput).toBe(false);

    const numericScanner = `import java.util.*;\npublic class Main {\n  public static void main(String args[]) {\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n  }\n}`;
    const hint = detectStdinRequirement(numericScanner, 'java');
    expect(hint.needsInput).toBe(true);
    expect(hint.samples.some((s) => s.label === 'Hello World' && hint.samples[0].label === 'Hello World')).toBe(true);

    expect(isStdinEofError('java.util.NoSuchElementException: No line found')).toBe(true);
    expect(isStdinEofError('java.util.NoSuchElementException at java.util.ArrayDeque.removeFirst')).toBe(false);
  });
});
