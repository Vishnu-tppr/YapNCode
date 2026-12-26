import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runDryRunTrace } from '../companion/src/dryRunTracer';

const UPPE_JAVA = `import java.util.Scanner;

public class Uppe {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String s = sc.nextLine();
        String result = "";
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 'a' && c <= 'z') {
                result += (char)(c - 32);
            } else {
                result += c;
            }
        }
        System.out.println(result);
    }
}
`;

const UPPE_PYTHON = `s = input()
result = ""
for c in s:
    if 'a' <= c <= 'z':
        result += chr(ord(c) - 32)
    else:
        result += c
print(result)
`;

const UPPE_JS = `const s = readline();
let result = "";
for (let i = 0; i < s.length; i++) {
  const c = s[i];
  if (c >= 'a' && c <= 'z') {
    result += String.fromCharCode(c.charCodeAt(0) - 32);
  } else {
    result += c;
  }
}
console.log(result);
`;

const SUM_C = `#include <stdio.h>
int main(void) {
    int sum = 0;
    for (int i = 1; i <= 5; i++) {
        sum += i;
    }
    printf("SUM=%d\\n", sum);
    return 0;
}
`;

const UPPE_CPP = `#include <iostream>
#include <string>
int main() {
    std::string s = "Hello 123";
    std::string out = "";
    for (char c : s) {
        if (c >= 'a' && c <= 'z') {
            out += static_cast<char>(c - 32);
        } else {
            out += c;
        }
    }
    std::cout << out << "\\n";
    return 0;
}
`;

describe('Real companion dry-run tracers (Java, Python, JavaScript, C, C++)', () => {
  it('traces Java if/else uppercase loop with stdin "Hello World 123" and matches direct java Run output', async () => {
    const stdin = 'Hello World 123\n';

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yapncode-java-run-'));
    let directOutput = '';
    try {
      const src = path.join(tmpDir, 'Uppe.java');
      await fs.writeFile(src, UPPE_JAVA, 'utf8');
      const jc = spawnSync('javac', [src], { encoding: 'utf8' });
      expect(jc.status).toBe(0);
      const jr = spawnSync('java', ['-cp', tmpDir, 'Uppe'], { input: stdin, encoding: 'utf8' });
      expect(jr.status).toBe(0);
      directOutput = jr.stdout;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }

    const trace = await runDryRunTrace({
      language: 'java',
      source: UPPE_JAVA,
      stdin,
      mainClass: 'Uppe'
    });

    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.truncated).toBe(false);
    expect(trace.steps.length).toBeGreaterThan(20);
    expect(trace.finalOutput).toBe(directOutput);
    expect(trace.finalOutput.trim()).toBe('HELLO WORLD 123');
  }, 15000);

  it('traces Python if/else uppercase loop with stdin "Hello World 123" and matches direct python3 Run output', async () => {
    const stdin = 'Hello World 123\n';
    const pyDirect = spawnSync('python3', ['-c', UPPE_PYTHON], { input: stdin, encoding: 'utf8' });
    expect(pyDirect.status).toBe(0);

    const trace = await runDryRunTrace({
      language: 'python',
      source: UPPE_PYTHON,
      stdin
    });

    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.truncated).toBe(false);
    expect(trace.steps.length).toBeGreaterThan(20);
    expect(trace.finalOutput).toBe(pyDirect.stdout);
    expect(trace.finalOutput.trim()).toBe('HELLO WORLD 123');
  }, 15000);

  it('traces JavaScript via Node V8 Inspector with stdin "Hello World 123"', async () => {
    const trace = await runDryRunTrace({
      language: 'javascript',
      source: UPPE_JS,
      stdin: 'Hello World 123\n'
    });
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThan(15);
    expect(trace.finalOutput.trim()).toBe('HELLO WORLD 123');
  }, 15000);

  it('traces C via native gcc execution with live variables', async () => {
    const trace = await runDryRunTrace({
      language: 'c',
      source: SUM_C,
      stdin: ''
    });
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThan(5);
    expect(trace.finalOutput.trim()).toBe('SUM=15');
    expect(trace.steps.at(-1)?.vars.sum).toBe('15');
  }, 15000);

  it('traces C++ via native g++ execution with live variables', async () => {
    const trace = await runDryRunTrace({
      language: 'cpp',
      source: UPPE_CPP,
      stdin: ''
    });
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThan(10);
    expect(trace.finalOutput.trim()).toBe('HELLO 123');
  }, 15000);

  it('returns "Dry Run not supported yet" for web markup without guessing', async () => {
    const trace = await runDryRunTrace({
      language: 'web',
      source: '<h1>Hello</h1>'
    });
    expect(trace.supported).toBe(false);
    expect(trace.steps).toEqual([]);
    expect(trace.stderr).toBe('Dry Run not supported yet');
  });

  it('enforces maxSteps limit cleanly on infinite loops', async () => {
    const trace = await runDryRunTrace({
      language: 'python',
      source: 'x = 0\nwhile True:\n    x += 1\n',
      maxSteps: 12,
      timeoutMs: 3000
    });
    expect(trace.supported).toBe(true);
    expect(trace.truncated).toBe(true);
    expect(trace.steps.length).toBeLessThanOrEqual(12);
  }, 10000);
});
