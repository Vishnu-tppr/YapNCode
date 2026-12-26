import type { LanguageId } from '../shared/types';

export interface ComplexityEstimate {
  time: string;
  space: string;
  reason: string;
}

type LoopKind = 'const' | 'log' | 'linear' | 'amortized';

interface LoopMetrics {
  /** Best (highest) combined polynomial/log loop product: [linearPower, logPower] */
  bestLinear: number;
  bestLog: number;
  hasSortInsideLoop: boolean;
  hasStringConcatInLoop: boolean;
  hasConstantOnlyLoops: boolean;
}

function stripCommentsAndStrings(code: string, language: LanguageId): string {
  if (language === 'python') {
    return code
      .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""')
      .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""')
      .replace(/#.*$/gm, '');
  }
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');
}

function isConstantBoundLoop(header: string, language: LanguageId): boolean {
  if (language === 'python') {
    // range(10) or range(0, 26) with pure integer literals
    if (/\brange\s*\(\s*\d+(?:\s*,\s*\d+(?:\s*,\s*-?\d+)?)?\s*\)/.test(header)) {
      return true;
    }
    return false;
  }
  // C/Java/JS: for (int i = 0; i < 26; i++) where upper bound is a numeric literal
  if (/^\s*for\s*\([^;=]*=\s*-?\d+\s*;\s*[A-Za-z_]\w*\s*(?:<=?|<|>=?|>|!=)\s*-?\d+\s*;/.test(header)) {
    return true;
  }
  return false;
}

function classifyLoopKind(header: string, bodySnippet: string, language: LanguageId): LoopKind {
  if (isConstantBoundLoop(header, language)) {
    return 'const';
  }
  const combined = `${header}\n${bodySnippet}`;
  // Logarithmic step in header or loop body (binary search / halving / doubling)
  if (
    /(\*=\s*2|\/=\s*2|\/\/=\s*2|>>=\s*1|<<=\s*1|=\s*\w+\s*(?:\/|\/\/)\s*2|=\s*\w+\s*\*\s*2)/.test(combined) ||
    (/\b(?:low|lo|left|l)\s*<=?\s*(?:high|hi|right|r)\b/.test(header) && /\bmid\b/.test(combined))
  ) {
    return 'log';
  }
  return 'linear';
}

function isSlidingWindowInnerWhile(header: string, bodySnippet: string): boolean {
  if (!/^\s*while\b/.test(header)) return false;
  // Two-pointer / sliding window shrinks left pointer monotonically without resetting it
  return /\b(?:left|l|start|lo)\s*(?:\+\+|\+=\s*1|=\s*(?:left|l|start|lo)\s*\+\s*1)/.test(bodySnippet);
}

function comparePower(aLin: number, aLog: number, bLin: number, bLog: number): number {
  if (aLin !== bLin) return aLin - bLin;
  return aLog - bLog;
}

function analyzeBraceLoops(cleaned: string, language: LanguageId): LoopMetrics {
  const lines = cleaned.split('\n');
  let braceDepth = 0;
  const stack: Array<{ depth: number; kind: LoopKind }> = [];
  let bestLinear = 0;
  let bestLog = 0;
  let hasSortInsideLoop = false;
  let hasStringConcatInLoop = false;
  let sawAnyLoop = false;

  const sortRe = /\b(Arrays\.sort|Collections\.sort|\.sort\s*\(|std::sort|qsort\s*\()/;
  const strConcatRe = /\b(?:res|result|ans|out|str|s)\s*\+=\s*|\b(?:res|result|ans|out|str)\s*=\s*(?:res|result|ans|out|str)\s*\+/;
  const hasBuilder = /\bStringBuilder|StringBuffer\b/.test(cleaned);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const isLoop = /^(?:for|while)\s*\(/.test(line) || /^do\s*\{/.test(line);
    if (isLoop) {
      sawAnyLoop = true;
      const lookahead = lines.slice(i + 1, Math.min(lines.length, i + 14)).join('\n');
      let kind = classifyLoopKind(line, lookahead, language);
      if (stack.length > 0 && kind === 'linear' && isSlidingWindowInnerWhile(line, lookahead)) {
        kind = 'amortized';
      }
      stack.push({ depth: braceDepth, kind });

      let curLin = 0;
      let curLog = 0;
      for (const frame of stack) {
        if (frame.kind === 'linear') curLin += 1;
        else if (frame.kind === 'log') curLog += 1;
      }
      if (comparePower(curLin, curLog, bestLinear, bestLog) > 0) {
        bestLinear = curLin;
        bestLog = curLog;
      }
    }

    if (stack.length > 0) {
      if (sortRe.test(line)) hasSortInsideLoop = true;
      if (!hasBuilder && (language === 'java' || language === 'javascript') && strConcatRe.test(line)) {
        hasStringConcatInLoop = true;
      }
    }

    const opens = (line.match(/\{/g) || []).length;
    const closes = (line.match(/\}/g) || []).length;
    braceDepth = Math.max(0, braceDepth + opens - closes);

    if (isLoop && opens === 0 && line.endsWith(';')) {
      stack.pop();
    } else if (closes > 0) {
      while (stack.length > 0 && braceDepth <= stack[stack.length - 1].depth) {
        stack.pop();
      }
    }
  }

  return {
    bestLinear,
    bestLog,
    hasSortInsideLoop,
    hasStringConcatInLoop,
    hasConstantOnlyLoops: sawAnyLoop && bestLinear === 0 && bestLog === 0
  };
}

function analyzePythonLoops(cleaned: string): LoopMetrics {
  const lines = cleaned.split('\n');
  const stack: Array<{ indent: number; kind: LoopKind }> = [];
  let bestLinear = 0;
  let bestLog = 0;
  let hasSortInsideLoop = false;
  let hasStringConcatInLoop = false;
  let sawAnyLoop = false;

  const sortRe = /\b(sorted\s*\(|\.sort\s*\()/;
  const strConcatRe = /\b(?:res|result|ans|out|s)\s*\+=\s*(?:ch|c|str\(|["'])/;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const indent = raw.search(/\S/);

    while (stack.length > 0 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const isLoop = /^(?:for|while)\b/.test(trimmed);
    if (isLoop) {
      sawAnyLoop = true;
      const lookahead = lines.slice(i + 1, Math.min(lines.length, i + 12)).join('\n');
      let kind = classifyLoopKind(trimmed, lookahead, 'python');
      if (stack.length > 0 && kind === 'linear' && isSlidingWindowInnerWhile(trimmed, lookahead)) {
        kind = 'amortized';
      }
      stack.push({ indent, kind });

      let curLin = 0;
      let curLog = 0;
      for (const frame of stack) {
        if (frame.kind === 'linear') curLin += 1;
        else if (frame.kind === 'log') curLog += 1;
      }
      if (comparePower(curLin, curLog, bestLinear, bestLog) > 0) {
        bestLinear = curLin;
        bestLog = curLog;
      }
    }

    if (stack.length > 0) {
      if (sortRe.test(trimmed)) hasSortInsideLoop = true;
      if (strConcatRe.test(trimmed)) hasStringConcatInLoop = true;
    }
  }

  return {
    bestLinear,
    bestLog,
    hasSortInsideLoop,
    hasStringConcatInLoop,
    hasConstantOnlyLoops: sawAnyLoop && bestLinear === 0 && bestLog === 0
  };
}

interface RecursionInfo {
  kind: 'none' | 'log' | 'linear' | 'nlogn' | 'exp' | 'factorial';
  stackSpace: 'O(1)' | 'O(log N)' | 'O(N)';
  detail: string;
}

function analyzeRecursion(cleaned: string, language: LanguageId, hasMemo: boolean): RecursionInfo {
  const fnBodies: Array<{ name: string; body: string }> = [];

  if (language === 'python') {
    const lines = cleaned.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(\s*)def\s+([A-Za-z_]\w*)\s*\(/);
      if (!m) continue;
      const defIndent = m[1].length;
      const name = m[2];
      const bodyLines: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        if (lines[j].search(/\S/) <= defIndent) break;
        bodyLines.push(lines[j]);
      }
      fnBodies.push({ name, body: bodyLines.join('\n') });
    }
  } else {
    const fnRe = /\b(?:(?:public|private|protected|static|final|inline|async)\s+)*(?:[\w<>\[\]]+\s+)?([A-Za-z_]\w*)\s*\([^;{}]*\)\s*\{/g;
    let match: RegExpExecArray | null;
    while ((match = fnRe.exec(cleaned)) !== null) {
      const name = match[1];
      if (['main', 'if', 'for', 'while', 'switch', 'catch', 'class', 'struct'].includes(name)) continue;
      let depth = 1;
      let pos = match.index + match[0].length;
      const start = pos;
      while (pos < cleaned.length && depth > 0) {
        if (cleaned[pos] === '{') depth++;
        else if (cleaned[pos] === '}') depth--;
        pos++;
      }
      fnBodies.push({ name, body: cleaned.slice(start, Math.max(start, pos - 1)) });
    }
  }

  for (const { name, body } of fnBodies) {
    const selfCalls = body.match(new RegExp(`\\b${name}\\s*\\(`, 'g')) || [];
    if (selfCalls.length === 0) continue;

    const halvesInput = /(\bmid\b|\/\s*2|\/\/\s*2|>>\s*1)/.test(body);
    const hasLoopInFn = /\b(?:for|while)\b/.test(body);

    if (selfCalls.length >= 2) {
      if (halvesInput) {
        // Master Theorem: T(n) = 2T(n/2) + O(n) -> O(N log N) (e.g., MergeSort / QuickSort)
        return {
          kind: 'nlogn',
          stackSpace: 'O(log N)',
          detail: `Divide-and-conquer recursion in ${name}()`
        };
      }
      if (hasMemo) {
        return {
          kind: 'linear',
          stackSpace: 'O(N)',
          detail: `Memoized recursion in ${name}()`
        };
      }
      return {
        kind: 'exp',
        stackSpace: 'O(N)',
        detail: `Branching recursion (${selfCalls.length} self-calls) in ${name}()`
      };
    }

    // Single self-call
    if (hasLoopInFn && !halvesInput && !hasMemo) {
      return {
        kind: 'factorial',
        stackSpace: 'O(N)',
        detail: `Backtracking recursion inside loop in ${name}()`
      };
    }
    if (halvesInput) {
      return {
        kind: 'log',
        stackSpace: 'O(log N)',
        detail: `Halving recursion (binary search) in ${name}()`
      };
    }
    return {
      kind: 'linear',
      stackSpace: 'O(N)',
      detail: `Linear recursion in ${name}()`
    };
  }

  return { kind: 'none', stackSpace: 'O(1)', detail: '' };
}

function formatPolyTime(lin: number, log: number): string {
  if (lin === 0 && log === 0) return 'O(1)';
  if (lin === 0 && log >= 1) return log === 1 ? 'O(log N)' : `O(log^${log} N)`;
  if (lin === 1 && log === 0) return 'O(N)';
  if (lin === 1 && log >= 1) return 'O(N log N)';
  if (lin === 2 && log === 0) return 'O(N²)';
  if (lin === 2 && log >= 1) return 'O(N² log N)';
  if (lin === 3 && log === 0) return 'O(N³)';
  return `O(N^${lin})`;
}

export function analyzeComplexity(code: string, language: LanguageId): ComplexityEstimate {
  if (language === 'web' || !code.trim()) {
    return { time: 'O(1)', space: 'O(1)', reason: 'Static markup or empty buffer.' };
  }

  const cleaned = stripCommentsAndStrings(code, language);
  const loops = language === 'python' ? analyzePythonLoops(cleaned) : analyzeBraceLoops(cleaned, language);
  const hasSort =
    /\b(Arrays\.sort|Collections\.sort|sorted\s*\(|\.sort\s*\(|std::sort|qsort\s*\()/i.test(cleaned);
  const hasMemo = /\b(memo|dp|cache|@lru_cache|@cache)\b/i.test(cleaned);
  const rec = analyzeRecursion(cleaned, language, hasMemo);

  // Space analysis across Java, Python, C, C++, JS
  const has2D =
    /\bnew\s+\w+\s*\[[^\]]+\]\s*\[[^\]]+\]|\bvector\s*<\s*vector|\[\[[^\]]*for\s+[^\]]*in\b|\[\s*\[\s*0\s*\]\s*\*\s*\w+\s*for\b/.test(cleaned);
  const hasLinearAux =
    /\b(HashMap|HashSet|LinkedHashMap|TreeMap|TreeSet|ArrayList|LinkedList|ArrayDeque|PriorityQueue|Stack|Queue|StringBuilder|StringBuffer|new\s+(?:int|long|char|String|boolean|double|float)\s*\[|dict\(|set\(|defaultdict|Counter|deque|vector\s*<|unordered_map|unordered_set|std::map|std::set|new\s+Map|new\s+Set|new\s+Array\s*\(|malloc\s*\(|calloc\s*\()/.test(cleaned) ||
    /\[\s*0\s*\]\s*\*\s*[A-Za-z_]/.test(cleaned) ||
    loops.hasStringConcatInLoop;

  // Determine dominant Time complexity
  let bestLin = loops.bestLinear;
  let bestLog = loops.bestLog;
  const reasons: string[] = [];

  if (loops.hasStringConcatInLoop && bestLin === 1) {
    bestLin = 2;
    reasons.push('String concatenation inside loop');
  }

  if (loops.hasSortInsideLoop) {
    if (comparePower(bestLin + 1, 1, bestLin, bestLog) > 0) {
      bestLin = Math.max(bestLin, 1) + 1;
      bestLog = 1;
    }
    reasons.push('Sorting inside loop');
  } else if (hasSort && comparePower(1, 1, bestLin, bestLog) > 0) {
    bestLin = 1;
    bestLog = 1;
    reasons.push('Built-in O(N log N) sort');
  }

  let time = formatPolyTime(bestLin, bestLog);

  if (rec.kind === 'factorial') {
    time = 'O(N!)';
    reasons.unshift(rec.detail);
  } else if (rec.kind === 'exp') {
    time = 'O(2^N)';
    reasons.unshift(rec.detail);
  } else if (rec.kind === 'nlogn' && comparePower(1, 1, bestLin, bestLog) >= 0) {
    time = 'O(N log N)';
    reasons.unshift(rec.detail);
  } else if (rec.kind === 'linear' && comparePower(1, 0, bestLin, bestLog) > 0) {
    time = 'O(N)';
    reasons.unshift(rec.detail);
  } else if (rec.kind === 'log' && comparePower(0, 1, bestLin, bestLog) > 0) {
    time = 'O(log N)';
    reasons.unshift(rec.detail);
  } else if (reasons.length === 0) {
    if (bestLin >= 3) reasons.push(`${bestLin} nested linear loops`);
    else if (bestLin === 2 && bestLog >= 1) reasons.push('Nested linear + logarithmic loops');
    else if (bestLin === 2) reasons.push('2 nested linear loops');
    else if (bestLin === 1 && bestLog >= 1) reasons.push('Linear loop with logarithmic inner loop');
    else if (bestLin === 1) reasons.push('Single linear pass');
    else if (bestLog >= 1) reasons.push('Logarithmic halving / binary-search loop');
    else if (loops.hasConstantOnlyLoops) reasons.push('Fixed constant-bound loop');
    else reasons.push('Constant-time statements');
  }

  // Determine dominant Space complexity
  let space = 'O(1)';
  if (has2D) {
    space = 'O(N·M)';
    reasons.push('2D grid / DP table allocated');
  } else if (hasLinearAux) {
    space = 'O(N)';
    reasons.push('Auxiliary linear collection / buffer');
  } else if (rec.stackSpace !== 'O(1)') {
    space = rec.stackSpace;
    reasons.push(`${rec.stackSpace} recursion call stack`);
  } else {
    reasons.push('Constant scalar variables');
  }

  return { time, space, reason: reasons.join(' · ') };
}
