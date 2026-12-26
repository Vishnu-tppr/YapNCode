import { describe, expect, it } from 'vitest';
import { runLocalBrowserDryRun } from '../extension/src/panel/dryRunEngine';

describe('In-browser Dry Run fallback (zero-setup across all 5 languages)', () => {
  it('traces Java loop, condition, variables, and System.out.println without companion', () => {
    const javaCode = `public class Main {
  public static void main(String[] args) {
    int sum = 0;
    for (int i = 1; i <= 4; i++) {
      sum = sum + i;
      System.out.println("i=" + i + " sum=" + sum);
    }
  }
}`;
    const trace = runLocalBrowserDryRun('java', javaCode, '');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThanOrEqual(5);
    expect(trace.finalOutput).toContain('i=1 sum=1');
    expect(trace.finalOutput).toContain('i=4 sum=10');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.vars.sum).toBe('10');
  });

  it('traces Python loop, variables, stdin input(), and print() without companion', () => {
    const pyCode = `name = input()
total = 0
for i in range(1, 4):
    total += i * 2
print(name, total)`;
    const trace = runLocalBrowserDryRun('python', pyCode, 'Vishnu\n');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThanOrEqual(4);
    expect(trace.finalOutput).toContain('Vishnu 12');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.vars.total).toBe('12');
  });

  it('traces JavaScript variables, loop, and console.log() without companion', () => {
    const jsCode = `let acc = 1;
for (let k = 1; k <= 4; k++) {
  acc = acc * k;
}
console.log("fact=" + acc);`;
    const trace = runLocalBrowserDryRun('javascript', jsCode, '');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThanOrEqual(4);
    expect(trace.finalOutput).toContain('fact=24');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.vars.acc).toBe('24');
  });

  it('traces C variables, loop, and printf() without companion', () => {
    const cCode = `#include <stdio.h>
int main() {
  int n = 3;
  int total = 0;
  for (int i = 1; i <= n; i++) {
    total += i;
  }
  printf("sum=%d\\n", total);
  return 0;
}`;
    const trace = runLocalBrowserDryRun('c', cCode, '');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThanOrEqual(4);
    expect(trace.finalOutput).toContain('sum=6');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.vars.total).toBe('6');
  });

  it('traces C++ variables, loop, and cout without companion', () => {
    const cppCode = `#include <iostream>
using namespace std;
int main() {
  int x = 5;
  int y = x * 3;
  cout << "ans=" << y << endl;
  return 0;
}`;
    const trace = runLocalBrowserDryRun('cpp', cppCode, '');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.steps.length).toBeGreaterThanOrEqual(3);
    expect(trace.finalOutput).toContain('ans=15');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.vars.y).toBe('15');
  });

  it('enforces maxSteps cleanly on infinite loops without hanging', () => {
    const inf = `int i = 0;
while (i >= 0) {
  i++;
}`;
    const trace = runLocalBrowserDryRun('java', inf, '', 40);
    expect(trace.supported).toBe(true);
    expect(trace.truncated).toBe(true);
    expect(trace.steps.length).toBeLessThanOrEqual(40);
  });

  it('isolates state completely when switching from File A to File B', () => {
    const fileA = `let alpha = 99;\nconsole.log(alpha);`;
    const fileB = `let beta = 42;\nconsole.log(beta);`;
    const traceA = runLocalBrowserDryRun('javascript', fileA, '');
    const traceB = runLocalBrowserDryRun('javascript', fileB, '');
    expect(traceA.finalOutput.trim()).toBe('99');
    expect(traceB.finalOutput.trim()).toBe('42');
    expect(traceB.steps[traceB.steps.length - 1].vars).not.toHaveProperty('alpha');
    expect(traceB.steps[traceB.steps.length - 1].vars.beta).toBe('42');
  });

  it('handles Java int[] array declarations, element mutations, and braces inside strings', () => {
    const code = `public class Main {
  public static void main(String[] args) {
    int[] arr = {2, 4, 6};
    arr[1] = 10;
    for (int i = 0; i < 3; i++) {
      System.out.println("{" + arr[i] + "}");
    }
  }
}`;
    const trace = runLocalBrowserDryRun('java', code, '');
    expect(trace.supported).toBe(true);
    expect(trace.finalOutput).toContain('{2}');
    expect(trace.finalOutput).toContain('{10}');
    expect(trace.finalOutput).toContain('{6}');
  });
});
