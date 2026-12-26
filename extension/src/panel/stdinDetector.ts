import type { LanguageId } from '../shared/types';

export interface StdinHint {
  needsInput: boolean;
  readerLabel: string;
  samples: Array<{ label: string; value: string }>;
  prompts: string[];
}

export interface OutputSegment {
  text: string;
  kind: 'stdout' | 'stdin';
}

/**
 * Strips single-line/block comments and string literals so commented-out or
 * printed Scanner/input text does not falsely trigger the Smart Input Prompt.
 */
function stripCommentsAndStrings(code: string, languageId: LanguageId): string {
  if (languageId === 'python') {
    return code.replace(/("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|#.*$/gm, (_m, str) =>
      str ? '""' : ''
    );
  }
  return code.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    (_m, str) => (str ? '""' : '')
  );
}

function unescapeLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

/**
 * Extracts user-facing console prompts printed immediately before stdin reads
 * (e.g. `System.out.print("Enter your number: "); int a = sc.nextInt();`,
 * Python `input("Enter your number: ")`, C `printf(...)`/`scanf(...)`, C++ `cout << ...`/`cin >>`).
 */
export function extractInputPrompts(code: string, languageId: LanguageId): string[] {
  const prompts: string[] = [];
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let pendingPrompt: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (languageId === 'python' && trimmed.startsWith('#')) continue;
    if (languageId !== 'python' && (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*'))) continue;

    if (languageId === 'java') {
      const printMatch = trimmed.match(/System\.out\.print(?:ln)?\s*\(\s*"((?:\\.|[^"\\])*)"\s*\)/);
      if (printMatch) {
        pendingPrompt = unescapeLiteral(printMatch[1]);
      }
      if (/\b\w+\.next(?:Line|Int|Long|Double|Float|Short|Byte|Boolean|BigInteger|BigDecimal)?\s*\(\s*\)|\breadLine\s*\(\s*\)/.test(trimmed)) {
        if (pendingPrompt) {
          prompts.push(pendingPrompt);
          pendingPrompt = null;
        }
      }
    } else if (languageId === 'python') {
      const inlineInput = trimmed.match(/\binput\s*\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*\)/);
      if (inlineInput) {
        prompts.push(unescapeLiteral(inlineInput[1] ?? inlineInput[2] ?? ''));
        pendingPrompt = null;
        continue;
      }
      const printMatch = trimmed.match(/\bprint\s*\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/);
      if (printMatch) {
        pendingPrompt = unescapeLiteral(printMatch[1] ?? printMatch[2] ?? '');
      }
      if (/\binput\s*\(\s*\)/.test(trimmed)) {
        if (pendingPrompt) {
          prompts.push(pendingPrompt);
          pendingPrompt = null;
        }
      }
    } else if (languageId === 'c') {
      const printMatch = trimmed.match(/\bprintf\s*\(\s*"((?:\\.|[^"\\])*)"\s*\)/);
      if (printMatch) {
        pendingPrompt = unescapeLiteral(printMatch[1]);
      }
      if (/\b(?:scanf|fgets|getchar|gets)\s*\(/.test(trimmed)) {
        if (pendingPrompt) {
          prompts.push(pendingPrompt);
          pendingPrompt = null;
        }
      }
    } else if (languageId === 'cpp') {
      const coutMatch = trimmed.match(/(?:std::)?cout\s*<<\s*"((?:\\.|[^"\\])*)"/);
      if (coutMatch) {
        pendingPrompt = unescapeLiteral(coutMatch[1]);
      }
      if (/\b(?:std::)?cin\s*>>|\bgetline\s*\(\s*(?:std::)?cin\b|\bscanf\s*\(/.test(trimmed)) {
        if (pendingPrompt) {
          prompts.push(pendingPrompt);
          pendingPrompt = null;
        }
      }
    }

    if (prompts.length >= 6) break;
  }

  return prompts;
}

/**
 * Interleaves non-interactive stdout with the user's entered stdin right after
 * each detected prompt (with a trailing newline), matching real interactive
 * terminal behavior: e.g. `Enter your number: 14241\nThis is palindrome`.
 */
export function interleaveStdoutWithStdin(
  stdout: string,
  stdin: string,
  prompts: string[]
): OutputSegment[] {
  if (!stdout) return [];
  const cleanStdin = stdin.replace(/\r\n/g, '\n');
  if (!cleanStdin.trim() || prompts.length === 0) {
    return [{ text: stdout, kind: 'stdout' }];
  }

  let inputVals = cleanStdin.split('\n').filter((line) => line.length > 0);
  if (inputVals.length === 1 && prompts.length > 1) {
    const tokens = inputVals[0].trim().split(/\s+/);
    if (tokens.length >= prompts.length) {
      inputVals = tokens;
    }
  }

  const segments: OutputSegment[] = [];
  let cursor = 0;

  for (let i = 0; i < prompts.length && i < inputVals.length; i++) {
    const prompt = prompts[i];
    const val = inputVals[i];
    if (!prompt) continue;

    const idx = stdout.indexOf(prompt, cursor);
    if (idx === -1) continue;

    const afterPrompt = idx + prompt.length;
    const remainder = stdout.slice(afterPrompt);

    // Avoid double-echoing if an interactive runner already echoed the value
    if (remainder.startsWith(val)) {
      continue;
    }

    segments.push({ text: stdout.slice(cursor, afterPrompt), kind: 'stdout' });
    segments.push({ text: `${val}\n`, kind: 'stdin' });
    cursor = afterPrompt;
  }

  if (cursor < stdout.length) {
    segments.push({ text: stdout.slice(cursor), kind: 'stdout' });
  }

  return segments.length > 0 ? segments : [{ text: stdout, kind: 'stdout' }];
}

/**
 * Detects whether the active source code reads from standard input (stdin)
 * and suggests smart 1-click sample inputs tailored to the code's input types.
 */
export function detectStdinRequirement(code: string, languageId: LanguageId): StdinHint {
  const clean = stripCommentsAndStrings(code, languageId);

  let needsInput = false;
  let readerLabel = 'stdin';

  if (languageId === 'java') {
    if (/Scanner\s*\(\s*System\.in\s*\)/.test(clean) || /\b\w+\.next(?:Line|Int|Long|Double|Float|Short|Byte|Boolean|BigInteger|BigDecimal)?\s*\(\s*\)/.test(clean)) {
      needsInput = true;
      readerLabel = 'Scanner(System.in)';
    } else if (/InputStreamReader\s*\(\s*System\.in\s*\)/.test(clean) || /System\.in\.read\s*\(/.test(clean)) {
      needsInput = true;
      readerLabel = 'BufferedReader(System.in)';
    }
  } else if (languageId === 'python') {
    if (/\binput\s*\(/.test(clean) || /\bsys\.stdin\b/.test(clean)) {
      needsInput = true;
      readerLabel = 'input()';
    }
  } else if (languageId === 'c') {
    if (/\b(scanf|fgets|getchar|gets)\s*\(/.test(clean)) {
      needsInput = true;
      readerLabel = 'scanf / stdin';
    }
  } else if (languageId === 'cpp') {
    if (/\bcin\s*>>/.test(clean) || /\bgetline\s*\(\s*(?:std::)?cin\b/.test(clean) || /\bscanf\s*\(/.test(clean)) {
      needsInput = true;
      readerLabel = 'std::cin';
    }
  }

  if (!needsInput) {
    return { needsInput: false, readerLabel: '', samples: [], prompts: [] };
  }

  const prompts = extractInputPrompts(code, languageId);

  // Strip main(String[] args) / main(String args[]) signature so it doesn't falsely classify numeric programs as string-reading
  const bodyWithoutMainSig = clean.replace(/\bmain\s*\(\s*(?:final\s+)?String\b[^)]*\)/g, 'main()');

  const readsString =
    /nextLine\s*\(|next\s*\(|String\s+\w+|getline\s*\(|fgets\s*\(|%s/.test(bodyWithoutMainSig) &&
    !/nextInt\s*\(|nextLong\s*\(|nextDouble\s*\(|%d/.test(bodyWithoutMainSig);

  const readsArray =
    /\[\s*\]|ArrayList|new\s+int\s*\[|for\s*\(|split\s*\(/.test(bodyWithoutMainSig) &&
    /nextInt\s*\(|nextLong\s*\(|int\s*\(\s*input|map\s*\(\s*int|%d|cin\s*>>/.test(bodyWithoutMainSig);

  if (readsString) {
    return {
      needsInput: true,
      readerLabel,
      prompts,
      samples: [
        { label: 'Hello World', value: 'Hello World' },
        { label: 'ITS SIMPLE', value: 'ITS SIMPLE' },
        { label: 'racecar', value: 'racecar' }
      ]
    };
  }

  if (readsArray) {
    return {
      needsInput: true,
      readerLabel,
      prompts,
      samples: [
        { label: '5 nums: 1 2 3 4 5', value: '5\n1 2 3 4 5' },
        { label: '5 nums: 0 1 0 3 12', value: '5\n0 1 0 3 12' },
        { label: 'Single: 42', value: '42' }
      ]
    };
  }

  return {
    needsInput: true,
    readerLabel,
    prompts,
    samples: [
      { label: 'Hello World', value: 'Hello World' },
      { label: '42', value: '42' },
      { label: '5 / 1 2 3 4 5', value: '5\n1 2 3 4 5' }
    ]
  };
}

/**
 * Checks whether stderr indicates an empty-stdin / EOF crash (e.g. Java Scanner.nextLine()).
 */
export function isStdinEofError(stderr: string | undefined | null): boolean {
  if (!stderr) return false;
  return /NoSuchElementException:\s*No line found|java\.util\.Scanner[\s\S]*NoSuchElementException|NoSuchElementException[\s\S]*java\.util\.Scanner|EOFError:\s*EOF when reading a line/i.test(stderr);
}
