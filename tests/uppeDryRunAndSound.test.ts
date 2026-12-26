import { describe, expect, it } from 'vitest';
import { runLocalBrowserDryRun } from '../extension/src/panel/dryRunEngine';
import { soundEngine } from '../extension/src/panel/soundEngine';
import { extractInputPrompts, interleaveStdoutWithStdin } from '../extension/src/panel/stdinDetector';

describe('Uppe.java instant Dry Run & char/ASCII semantics', () => {
  it('traces Uppe.java with stdin "Hello World 123" and outputs exact "HELLO WORLD 123"', () => {
    const uppeJava = `import java.util.*;

public class Uppe {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String s = sc.nextLine();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 'a' && c <= 'z') {
                System.out.print((char) (c - 32));
            } else {
                System.out.print(c);
            }
        }
    }
}`;
    const trace = runLocalBrowserDryRun('java', uppeJava, 'Hello World 123\n');
    expect(trace.supported).toBe(true);
    expect(trace.exitCode).toBe(0);
    expect(trace.finalOutput).toBe('HELLO WORLD 123');
    expect(trace.steps.length).toBeGreaterThanOrEqual(30);
    // Verify c tracked individual characters across iterations
    const cValues = trace.steps.map((st) => st.vars.c).filter(Boolean);
    expect(cValues).toContain('H');
    expect(cValues).toContain('e');
    expect(cValues).toContain('z'.length ? 'o' : '');
  });

  it('supports Python ord()/chr() and JS charCodeAt()/String.fromCharCode()', () => {
    const pyCode = `s = input()
out = ""
for i in range(len(s)):
    ch = s[i]
    if ord(ch) >= 97 and ord(ch) <= 122:
        out += chr(ord(ch) - 32)
    else:
        out += ch
print(out)`;
    const pyTrace = runLocalBrowserDryRun('python', pyCode, 'abc 123\n');
    expect(pyTrace.finalOutput.trim()).toBe('ABC 123');

    const jsCode = `let s = "hi!";
let res = "";
for (let i = 0; i < s.length; i++) {
  let code = s.charCodeAt(i);
  if (code >= 97 && code <= 122) {
    res = res + String.fromCharCode(code - 32);
  } else {
    res = res + s.charAt(i);
  }
}
console.log(res);`;
    const jsTrace = runLocalBrowserDryRun('javascript', jsCode, '');
    expect(jsTrace.finalOutput.trim()).toBe('HI!');
  });
});

describe('SoundEngine volume control', () => {
  it('supports clamped volume scaling (0 to 1) with boosted default gain', () => {
    expect(typeof soundEngine.getVolume).toBe('function');
    expect(typeof soundEngine.setVolume).toBe('function');
    soundEngine.setVolume(0);
    expect(soundEngine.getVolume()).toBe(0);
    soundEngine.setVolume(1.5);
    expect(soundEngine.getVolume()).toBe(1);
    soundEngine.setVolume(-0.2);
    expect(soundEngine.getVolume()).toBe(0);
    soundEngine.setVolume(0.8);
    expect(soundEngine.getVolume()).toBeCloseTo(0.8, 3);
  });

  it('traces Java palindrome loop with integer division (a = a / 10) for stdin "14241"', () => {
    const code = `import java.util.*;
class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.print("Enter your number: ");
        int a = sc.nextInt();
        int v = a;
        int r = 0;
        while (a > 0) {
            int c = a % 10;
            r = r * 10 + c;
            a = a / 10;
        }
        if (v == r) {
            System.out.print("This is palindrome");
        } else {
            System.out.print("This is not a palindrome");
        }
    }
}`;
    const trace = runLocalBrowserDryRun('java', code, '14241');
    expect(trace.supported).toBe(true);
    expect(trace.finalOutput).toBe('Enter your number: 14241\nThis is palindrome');
  });
});

describe('Interactive prompt extraction & stdout/stdin interleaving', () => {
  it('extracts prompts for Java, Python, C, and C++', () => {
    expect(
      extractInputPrompts('System.out.print("Enter your number: ");\nint a = sc.nextInt();', 'java')
    ).toEqual(['Enter your number: ']);
    expect(
      extractInputPrompts('n = int(input("Enter N: "))', 'python')
    ).toEqual(['Enter N: ']);
    expect(
      extractInputPrompts('printf("Value: ");\nscanf("%d", &x);', 'c')
    ).toEqual(['Value: ']);
    expect(
      extractInputPrompts('cout << "Enter x: ";\ncin >> x;', 'cpp')
    ).toEqual(['Enter x: ']);
  });

  it('interleaves user input right after prompts in Output without corrupting promptless output', () => {
    const segs = interleaveStdoutWithStdin(
      'Enter your number: This is palindrome',
      '14241',
      ['Enter your number: ']
    );
    expect(segs).toEqual([
      { text: 'Enter your number: ', kind: 'stdout' },
      { text: '14241\n', kind: 'stdin' },
      { text: 'This is palindrome', kind: 'stdout' }
    ]);

    // Multi-prompt interleaving
    const multi = interleaveStdoutWithStdin(
      'First: Second: Sum = 30',
      '10\n20',
      ['First: ', 'Second: ']
    );
    expect(multi.map((s) => s.text).join('')).toBe('First: 10\nSecond: 20\nSum = 30');

    // No prompt -> untouched stdout
    expect(interleaveStdoutWithStdin('HELLO WORLD', 'Hello World', [])).toEqual([
      { text: 'HELLO WORLD', kind: 'stdout' }
    ]);
  });
});
