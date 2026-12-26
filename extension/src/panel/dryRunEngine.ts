import type { LanguageId } from '../shared/types';
import type { CompanionDryRunResponse, CompanionDryRunStep } from './companionClient';

export interface DryRunStep {
  step: number;
  line: number;
  code: string;
  action: string;
  vars: Record<string, string>;
  changedVars: string[];
  outputSoFar: string;
  kind: 'init' | 'assign' | 'loop' | 'branch' | 'print' | 'done';
}

export interface DryRunTrace {
  supported: boolean;
  steps: DryRunStep[];
  finalOutput: string;
  stderr: string;
  exitCode: number;
  truncated: boolean;
  note?: string;
}

export const SUPPORTED_DRY_RUN_LANGUAGES: ReadonlySet<LanguageId> = new Set(['java', 'python', 'javascript', 'c', 'cpp']);

export function isDryRunSupported(language: LanguageId): boolean {
  return SUPPORTED_DRY_RUN_LANGUAGES.has(language);
}

function classifyStepKind(raw: CompanionDryRunStep, prevOutput: string): DryRunStep['kind'] {
  if (raw.outputSoFar.length > prevOutput.length) return 'print';
  const trimmed = raw.code.trim();
  if (/^(?:for|while)\b/.test(trimmed)) return 'loop';
  if (/^(?:if|else|elif|switch|case)\b/.test(trimmed)) return 'branch';
  if (raw.changedVars.length > 0) return 'assign';
  return 'init';
}

function describeRealStep(raw: CompanionDryRunStep, prevOutput: string): string {
  const parts: string[] = [];
  if (raw.changedVars.length > 0) {
    const summary = raw.changedVars
      .slice(0, 3)
      .map((name) => `${name} = ${raw.vars[name] ?? ''}`)
      .join(', ');
    parts.push(summary);
  }
  if (raw.outputSoFar.length > prevOutput.length) {
    const delta = raw.outputSoFar.slice(prevOutput.length).replace(/\r?\n$/, '');
    if (delta) parts.push(`output: ${delta}`);
  }
  if (parts.length > 0) return parts.join(' · ');
  if (raw.method) return `${raw.method}()`;
  return `Line ${raw.line}`;
}

export function mapCompanionDryRunTrace(response: CompanionDryRunResponse): DryRunTrace {
  if (!response.supported) {
    return {
      supported: false,
      steps: [],
      finalOutput: '',
      stderr: '',
      exitCode: 0,
      truncated: false,
      note: 'Dry Run not supported yet'
    };
  }

  let prevOutput = '';
  const steps: DryRunStep[] = response.steps.map((raw) => {
    const kind = classifyStepKind(raw, prevOutput);
    const action = describeRealStep(raw, prevOutput);
    prevOutput = raw.outputSoFar;
    return {
      step: raw.step,
      line: raw.line,
      code: raw.code,
      action,
      vars: raw.vars,
      changedVars: raw.changedVars,
      outputSoFar: raw.outputSoFar,
      kind
    };
  });

  if (steps.length > 0 && response.exitCode === 0 && !response.truncated) {
    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      outputSoFar: response.finalOutput || steps[steps.length - 1].outputSoFar,
      kind: 'done'
    };
  }

  let note: string | undefined;
  if (response.exitCode === 124) {
    note = response.stderr || 'Dry Run timed out.';
  } else if (response.truncated) {
    note = `Trace reached the step limit (${steps.length} steps).`;
  } else if (response.stderr && steps.length === 0) {
    note = response.stderr;
  }

  return {
    supported: true,
    steps,
    finalOutput: response.finalOutput,
    stderr: response.stderr,
    exitCode: response.exitCode,
    truncated: response.truncated,
    note
  };
}

// ============================================================================
// Tier 2: MV3 CSP-Safe In-Browser Dry Run Fallback Engine (All 5 Languages)
// Runs automatically whenever the local Companion is offline or unreachable,
// so Dry Run ALWAYS starts immediately with zero server setup.
// ============================================================================

type RuntimeVal = number | string | boolean | RuntimeVal[];

interface ExecState {
  lang: LanguageId;
  env: Record<string, RuntimeVal>;
  prevSerialized: Record<string, string>;
  output: string;
  stdinLines: string[];
  stdinLineIdx: number;
  stdinTokens: string[];
  stdinTokenIdx: number;
  steps: DryRunStep[];
  maxSteps: number;
  truncated: boolean;
  returned: boolean;
}

function formatVal(val: RuntimeVal): string {
  if (Array.isArray(val)) return `[${val.map(formatVal).join(', ')}]`;
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  return String(val);
}

function serializeEnv(env: Record<string, RuntimeVal>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    out[k] = formatVal(v);
  }
  return out;
}

function recordStep(
  state: ExecState,
  line: number,
  code: string,
  kind: DryRunStep['kind']
): boolean {
  if (state.steps.length >= state.maxSteps) {
    state.truncated = true;
    return false;
  }
  const serialized = serializeEnv(state.env);
  const changedVars: string[] = [];
  for (const [k, v] of Object.entries(serialized)) {
    if (state.prevSerialized[k] !== v) {
      changedVars.push(k);
    }
  }
  const prevOutput = state.steps.length > 0 ? state.steps[state.steps.length - 1].outputSoFar : '';
  const parts: string[] = [];
  if (changedVars.length > 0) {
    parts.push(changedVars.slice(0, 3).map((k) => `${k} = ${serialized[k]}`).join(', '));
  }
  if (state.output.length > prevOutput.length) {
    const delta = state.output.slice(prevOutput.length).replace(/\r?\n$/, '');
    if (delta) parts.push(`output: ${delta}`);
  }
  const action = parts.length > 0 ? parts.join(' · ') : `Line ${line}`;

  state.steps.push({
    step: state.steps.length + 1,
    line,
    code: code.trim(),
    action,
    vars: serialized,
    changedVars,
    outputSoFar: state.output,
    kind: state.output.length > prevOutput.length ? 'print' : kind
  });
  state.prevSerialized = serialized;
  return true;
}

function unescapeString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function splitTopLevel(input: string, sep: string): string[] {
  const parts: string[] = [];
  let depthParen = 0;
  let depthBracket = 0;
  let quote: string | null = null;
  let current = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < input.length) {
        current += input[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);

    if (depthParen === 0 && depthBracket === 0 && input.slice(i, i + sep.length) === sep) {
      parts.push(current.trim());
      current = '';
      i += sep.length - 1;
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0 || parts.length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

function echoStdinAfterPrompt(state: ExecState, val: string): void {
  if (val !== '' && state.output.length > 0 && !state.output.endsWith('\n')) {
    state.output += `${val}\n`;
  }
}

function readNextLine(state: ExecState): string {
  if (state.stdinLineIdx < state.stdinLines.length) {
    const val = state.stdinLines[state.stdinLineIdx++];
    echoStdinAfterPrompt(state, val);
    return val;
  }
  return '';
}

function readNextToken(state: ExecState): string {
  if (state.stdinTokenIdx < state.stdinTokens.length) {
    const val = state.stdinTokens[state.stdinTokenIdx++];
    echoStdinAfterPrompt(state, val);
    return val;
  }
  return '';
}

function emitPythonInputPrompt(expr: string, state: ExecState): void {
  const m = expr.match(/input\s*\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*\)/);
  if (m) {
    const prompt = (m[1] ?? m[2] ?? '').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    if (prompt) state.output += prompt;
  }
}

function toNum(v: RuntimeVal): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    if (v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
    if (v.length === 1) return v.charCodeAt(0);
    return 0;
  }
  return 0;
}

function toBool(v: RuntimeVal): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return v.length > 0;
}

// Pure-TS recursive-descent expression evaluator (100% MV3 CSP compliant — zero eval/Function)
function evalExpr(rawExpr: string, state: ExecState): RuntimeVal {
  const expr = rawExpr.trim();
  if (!expr) return 0;

  // Strip outer matching parentheses
  if (expr.startsWith('(') && expr.endsWith(')')) {
    let depth = 0;
    let wrapsWhole = true;
    let q: string | null = null;
    for (let i = 0; i < expr.length; i++) {
      const c = expr[i];
      if (q) {
        if (c === '\\') i++;
        else if (c === q) q = null;
        continue;
      }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0 && i < expr.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
    }
    if (wrapsWhole) return evalExpr(expr.slice(1, -1), state);
  }

  // Java/C/C++ type casts: (char) expr, (int) expr, (long) expr, (double) expr
  const castMatch = expr.match(/^\(\s*(char|int|long|short|double|float)\s*\)\s*(.+)$/);
  if (castMatch) {
    const targetType = castMatch[1];
    const innerVal = evalExpr(castMatch[2], state);
    if (targetType === 'char') {
      const code = Math.trunc(toNum(innerVal));
      return String.fromCharCode(code);
    }
    if (targetType === 'int' || targetType === 'long' || targetType === 'short') {
      return Math.trunc(toNum(innerVal));
    }
    return toNum(innerVal);
  }

  // Handle stdin calls directly
  if (/^input\s*\([^)]*\)$/.test(expr)) {
    emitPythonInputPrompt(expr, state);
    return readNextLine(state);
  }
  if (/^int\s*\(\s*input\s*\([^)]*\)\s*\)$/.test(expr)) {
    emitPythonInputPrompt(expr, state);
    return parseInt(readNextLine(state), 10) || 0;
  }
  if (/^float\s*\(\s*input\s*\([^)]*\)\s*\)$/.test(expr)) {
    emitPythonInputPrompt(expr, state);
    return parseFloat(readNextLine(state)) || 0;
  }
  if (/^[A-Za-z_]\w*\.nextLine\s*\(\s*\)$/.test(expr)) return readNextLine(state);
  if (/^[A-Za-z_]\w*\.nextInt\s*\(\s*\)$/.test(expr)) return parseInt(readNextToken(state), 10) || 0;
  if (/^[A-Za-z_]\w*\.nextLong\s*\(\s*\)$/.test(expr)) return parseInt(readNextToken(state), 10) || 0;
  if (/^[A-Za-z_]\w*\.nextDouble\s*\(\s*\)$/.test(expr)) return parseFloat(readNextToken(state)) || 0;
  if (/^[A-Za-z_]\w*\.next\s*\(\s*\)$/.test(expr)) return readNextToken(state);

  // Logical OR: || or ` or `
  for (const op of ['||', ' or ']) {
    const parts = splitTopLevel(expr, op);
    if (parts.length > 1) {
      return parts.some((p) => toBool(evalExpr(p, state)));
    }
  }

  // Logical AND: && or ` and `
  for (const op of ['&&', ' and ']) {
    const parts = splitTopLevel(expr, op);
    if (parts.length > 1) {
      return parts.every((p) => toBool(evalExpr(p, state)));
    }
  }

  // Comparison operators (check 2-char before 1-char)
  for (const op of ['===', '!==', '==', '!=', '<=', '>=', '<', '>']) {
    const idx = findTopLevelOp(expr, op);
    if (idx > 0) {
      const left = evalExpr(expr.slice(0, idx), state);
      const right = evalExpr(expr.slice(idx + op.length), state);
      switch (op) {
        case '===':
        case '==': return String(left) === String(right);
        case '!==':
        case '!=': return String(left) !== String(right);
        case '<=': return toNum(left) <= toNum(right);
        case '>=': return toNum(left) >= toNum(right);
        case '<': return toNum(left) < toNum(right);
        case '>': return toNum(left) > toNum(right);
      }
    }
  }

  // Addition / Subtraction (rightmost top-level so left-associative)
  const addIdx = findRightmostTopLevelAdditive(expr);
  if (addIdx > 0) {
    const op = expr[addIdx];
    const left = evalExpr(expr.slice(0, addIdx), state);
    const right = evalExpr(expr.slice(addIdx + 1), state);
    if (op === '+') {
      if (typeof left === 'string' || typeof right === 'string') {
        return formatVal(left) + formatVal(right);
      }
      return toNum(left) + toNum(right);
    }
    return toNum(left) - toNum(right);
  }

  // Multiplication / Division / Modulo (rightmost top-level)
  const mulIdx = findRightmostTopLevelMultiplicative(expr);
  if (mulIdx > 0) {
    const isFloorDiv = expr.slice(mulIdx - 1, mulIdx + 1) === '//';
    const opStart = isFloorDiv ? mulIdx - 1 : mulIdx;
    const op = isFloorDiv ? '//' : expr[mulIdx];
    const left = toNum(evalExpr(expr.slice(0, opStart), state));
    const right = toNum(evalExpr(expr.slice(mulIdx + 1), state));
    if (op === '*') return left * right;
    if (op === '//') return right === 0 ? 0 : Math.floor(left / right);
    if (op === '/') {
      if (right === 0) return 0;
      const isIntDivLang = state.lang === 'java' || state.lang === 'c' || state.lang === 'cpp';
      const hasDecimalLiteral = expr.slice(0, opStart).includes('.') || expr.slice(mulIdx + 1).includes('.');
      if (isIntDivLang && !hasDecimalLiteral && Number.isInteger(left) && Number.isInteger(right)) {
        return Math.trunc(left / right);
      }
      return Number.isInteger(left) && Number.isInteger(right) && left % right === 0
        ? left / right
        : Number((left / right).toFixed(4));
    }
    return right === 0 ? 0 : left % right;
  }

  // Unary NOT / minus
  if (expr.startsWith('!') && !expr.startsWith('!=')) return !toBool(evalExpr(expr.slice(1), state));
  if (/^not\s+/.test(expr)) return !toBool(evalExpr(expr.replace(/^not\s+/, ''), state));
  if (expr.startsWith('-')) return -toNum(evalExpr(expr.slice(1), state));

  // String literal
  if ((expr.startsWith('"') && expr.endsWith('"')) || (expr.startsWith("'") && expr.endsWith("'"))) {
    return unescapeString(expr.slice(1, -1));
  }

  // Array literal [...]
  if (expr.startsWith('[') && expr.endsWith(']')) {
    const inner = expr.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ',').map((item) => evalExpr(item, state));
  }

  // Builtin & method helpers: len(x), ord/chr, String.fromCharCode, s.length(), s.charAt(i), etc.
  const callMatch = expr.match(/^([A-Za-z_][\w.]*)\s*\((.*)\)$/);
  if (callMatch) {
    const fn = callMatch[1];
    const args = callMatch[2].trim() ? splitTopLevel(callMatch[2], ',').map((a) => evalExpr(a, state)) : [];
    if (fn === 'len' && args.length === 1) {
      const a = args[0];
      return Array.isArray(a) || typeof a === 'string' ? a.length : 0;
    }
    if (fn === 'ord' && args.length === 1) {
      const str = String(args[0] ?? '');
      return str.length > 0 ? str.charCodeAt(0) : 0;
    }
    if ((fn === 'chr' || fn === 'String.fromCharCode') && args.length >= 1) {
      return String.fromCharCode(Math.trunc(toNum(args[0])));
    }
    if (fn === 'Character.toUpperCase' && args.length === 1) return String(args[0] ?? '').toUpperCase();
    if (fn === 'Character.toLowerCase' && args.length === 1) return String(args[0] ?? '').toLowerCase();
    if (fn === 'Character.isLetter' && args.length === 1) return /^[A-Za-z]$/.test(String(args[0] ?? ''));
    if (fn === 'Character.isDigit' && args.length === 1) return /^[0-9]$/.test(String(args[0] ?? ''));
    if (fn === 'Character.isUpperCase' && args.length === 1) return /^[A-Z]$/.test(String(args[0] ?? ''));
    if (fn === 'Character.isLowerCase' && args.length === 1) return /^[a-z]$/.test(String(args[0] ?? ''));
    if (fn === 'int' || fn === 'parseInt') return parseInt(String(args[0] ?? 0), 10) || 0;
    if (fn === 'float' || fn === 'parseFloat') return parseFloat(String(args[0] ?? 0)) || 0;
    if (fn === 'str' || fn === 'String') return formatVal(args[0] ?? '');
    if (fn === 'abs' || fn === 'Math.abs') return Math.abs(toNum(args[0] ?? 0));
    if (fn === 'max' || fn === 'Math.max') return Math.max(...args.map(toNum));
    if (fn === 'min' || fn === 'Math.min') return Math.min(...args.map(toNum));

    // Instance method call on variable: target.method(...)
    const dotIdx = fn.indexOf('.');
    if (dotIdx > 0) {
      const objName = fn.slice(0, dotIdx);
      const methodName = fn.slice(dotIdx + 1);
      if (objName in state.env) {
        const target = state.env[objName];
        if ((methodName === 'length' || methodName === 'size') && (typeof target === 'string' || Array.isArray(target))) {
          return target.length;
        }
        if (typeof target === 'string') {
          if (methodName === 'charAt') {
            const idx = Math.trunc(toNum(args[0] ?? 0));
            return idx >= 0 && idx < target.length ? target[idx] : '';
          }
          if (methodName === 'charCodeAt') {
            const idx = Math.trunc(toNum(args[0] ?? 0));
            return idx >= 0 && idx < target.length ? target.charCodeAt(idx) : 0;
          }
          if (methodName === 'toUpperCase' || methodName === 'upper') return target.toUpperCase();
          if (methodName === 'toLowerCase' || methodName === 'lower') return target.toLowerCase();
          if (methodName === 'trim' || methodName === 'strip') return target.trim();
          if (methodName === 'substring' || methodName === 'slice') {
            const a = Math.trunc(toNum(args[0] ?? 0));
            return args.length >= 2 ? target.slice(a, Math.trunc(toNum(args[1]))) : target.slice(a);
          }
          if (methodName === 'indexOf') return target.indexOf(String(args[0] ?? ''));
          if (methodName === 'contains' || methodName === 'includes') return target.includes(String(args[0] ?? ''));
          if (methodName === 'equals') return target === String(args[0] ?? '');
        }
      }
    }
  }

  // Property access: x.length or x.length() or x.size()
  const lenProp = expr.match(/^([A-Za-z_]\w*)\.(?:length(?:\(\))?|size\(\))$/);
  if (lenProp && lenProp[1] in state.env) {
    const v = state.env[lenProp[1]];
    return Array.isArray(v) || typeof v === 'string' ? v.length : 0;
  }

  // Array indexing: arr[idx]
  const idxMatch = expr.match(/^([A-Za-z_]\w*)\[(.+)\]$/);
  if (idxMatch && idxMatch[1] in state.env) {
    const target = state.env[idxMatch[1]];
    const idx = toNum(evalExpr(idxMatch[2], state));
    if (Array.isArray(target)) return target[idx] ?? 0;
    if (typeof target === 'string') return target[idx] ?? '';
  }

  // Booleans / numbers
  if (expr === 'true' || expr === 'True') return true;
  if (expr === 'false' || expr === 'False') return false;
  if (/^\d+(?:\.\d+)?$/.test(expr)) return Number(expr);

  // Variable lookup
  if (/^[A-Za-z_]\w*$/.test(expr) && expr in state.env) {
    return state.env[expr];
  }

  return expr;
}

function findTopLevelOp(expr: string, op: string): number {
  let depthP = 0;
  let depthB = 0;
  let q: string | null = null;
  for (let i = 0; i <= expr.length - op.length; i++) {
    const c = expr[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') depthP++;
    else if (c === ')') depthP--;
    else if (c === '[') depthB++;
    else if (c === ']') depthB--;
    if (depthP === 0 && depthB === 0 && expr.slice(i, i + op.length) === op) {
      // Avoid matching `<` inside `<=` or `<<`
      if (op.length === 1 && (expr[i + 1] === '=' || expr[i + 1] === op || expr[i - 1] === op || expr[i - 1] === '=' || expr[i - 1] === '!')) {
        continue;
      }
      return i;
    }
  }
  return -1;
}

function findRightmostTopLevelAdditive(expr: string): number {
  let depthP = 0;
  let depthB = 0;
  let q: string | null = null;
  let found = -1;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') depthP++;
    else if (c === ')') depthP--;
    else if (c === '[') depthB++;
    else if (c === ']') depthB--;
    if (depthP === 0 && depthB === 0 && (c === '+' || c === '-') && i > 0) {
      const prev = expr.slice(0, i).trimEnd();
      const lastPrev = prev[prev.length - 1] ?? '';
      if (!/[+\-*/%=(!<>,&|]/.test(lastPrev) && expr[i + 1] !== c) {
        found = i;
      }
    }
  }
  return found;
}

function findRightmostTopLevelMultiplicative(expr: string): number {
  let depthP = 0;
  let depthB = 0;
  let q: string | null = null;
  let found = -1;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') depthP++;
    else if (c === ')') depthP--;
    else if (c === '[') depthB++;
    else if (c === ']') depthB--;
    if (depthP === 0 && depthB === 0 && (c === '*' || c === '/' || c === '%') && i > 0) {
      found = i;
    }
  }
  return found;
}

function formatPrintf(fmt: string, args: RuntimeVal[]): string {
  let idx = 0;
  return unescapeString(fmt).replace(/%(?:\.\d+)?(?:ll|l)?([dfsc])/g, (_m, spec) => {
    const val = args[idx++] ?? '';
    if (spec === 'd') return String(Math.trunc(toNum(val)));
    if (spec === 'f') return String(toNum(val));
    return formatVal(val);
  });
}

function executeSimpleStatement(rawStmt: string, lineNo: number, language: LanguageId, state: ExecState): boolean {
  const stmt = rawStmt.replace(/;+\s*$/, '').trim();
  if (!stmt || stmt === '{' || stmt === '}') return true;

  // Skip boilerplate / declarations without executable effect
  if (
    /^(?:import |package |#include\b|using namespace\b|public\s+class\b|class\s+\w+|public\s+static\s+void\s+main\b|int\s+main\s*\(|void\s+main\s*\(|Scanner\s+\w+\s*=)/.test(
      stmt
    )
  ) {
    return true;
  }

  // Return statement
  if (/^return\b/.test(stmt)) {
    state.returned = true;
    return recordStep(state, lineNo, rawStmt, 'done');
  }

  // Java System.out.println / System.out.print
  const javaPrint = stmt.match(/^System\.out\.(println|print)\s*\((.*)\)$/);
  if (javaPrint) {
    const arg = javaPrint[2].trim();
    const text = arg ? formatVal(evalExpr(arg, state)) : '';
    state.output += javaPrint[1] === 'println' ? `${text}\n` : text;
    return recordStep(state, lineNo, rawStmt, 'print');
  }

  // JS console.log
  const jsLog = stmt.match(/^console\.log\s*\((.*)\)$/);
  if (jsLog) {
    const args = jsLog[1].trim() ? splitTopLevel(jsLog[1], ',').map((a) => formatVal(evalExpr(a, state))) : [];
    state.output += `${args.join(' ')}\n`;
    return recordStep(state, lineNo, rawStmt, 'print');
  }

  // Python print(...)
  const pyPrint = language === 'python' ? stmt.match(/^print\s*\((.*)\)$/) : null;
  if (pyPrint) {
    const args = pyPrint[1].trim() ? splitTopLevel(pyPrint[1], ',').map((a) => formatVal(evalExpr(a, state))) : [];
    state.output += `${args.join(' ')}\n`;
    return recordStep(state, lineNo, rawStmt, 'print');
  }

  // C printf(...)
  const cPrintf = stmt.match(/^printf\s*\((.*)\)$/);
  if (cPrintf) {
    const rawArgs = splitTopLevel(cPrintf[1], ',');
    if (rawArgs.length > 0) {
      const fmtVal = evalExpr(rawArgs[0], state);
      const rest = rawArgs.slice(1).map((a) => evalExpr(a, state));
      state.output += formatPrintf(String(fmtVal), rest);
    }
    return recordStep(state, lineNo, rawStmt, 'print');
  }

  // C++ cout << ...
  const cppCout = stmt.match(/^(?:std::)?cout\s*<<(.+)$/);
  if (cppCout) {
    const segments = splitTopLevel(cppCout[1], '<<');
    let chunk = '';
    for (const seg of segments) {
      const t = seg.trim();
      if (t === 'endl' || t === 'std::endl') {
        chunk += '\n';
      } else if (t) {
        chunk += formatVal(evalExpr(t, state));
      }
    }
    state.output += chunk;
    return recordStep(state, lineNo, rawStmt, 'print');
  }

  // C++ cin >> a >> b
  const cppCin = stmt.match(/^(?:std::)?cin\s*>>(.+)$/);
  if (cppCin) {
    const targets = splitTopLevel(cppCin[1], '>>');
    for (const t of targets) {
      const name = t.trim();
      if (/^[A-Za-z_]\w*$/.test(name)) {
        const tok = readNextToken(state);
        state.env[name] = /^-?\d+(?:\.\d+)?$/.test(tok) ? Number(tok) : tok;
      }
    }
    return recordStep(state, lineNo, rawStmt, 'assign');
  }

  // Increment / decrement: i++ / ++i / i-- / --i
  const incMatch = stmt.match(/^(?:(\+\+|--)([A-Za-z_]\w*)|([A-Za-z_]\w*)(\+\+|--))$/);
  if (incMatch) {
    const op = incMatch[1] || incMatch[4];
    const name = incMatch[2] || incMatch[3];
    const cur = toNum(state.env[name] ?? 0);
    state.env[name] = op === '++' ? cur + 1 : cur - 1;
    return recordStep(state, lineNo, rawStmt, 'assign');
  }

  // Compound assignment: x += expr
  const compMatch = stmt.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=|%=)\s*(.+)$/);
  if (compMatch) {
    const [, name, op, rhs] = compMatch;
    const cur = state.env[name] ?? 0;
    const val = evalExpr(rhs, state);
    if (op === '+=') {
      state.env[name] = typeof cur === 'string' || typeof val === 'string' ? formatVal(cur) + formatVal(val) : toNum(cur) + toNum(val);
    } else if (op === '-=') state.env[name] = toNum(cur) - toNum(val);
    else if (op === '*=') state.env[name] = toNum(cur) * toNum(val);
    else if (op === '/=') state.env[name] = toNum(val) === 0 ? 0 : toNum(cur) / toNum(val);
    else if (op === '%=') state.env[name] = toNum(val) === 0 ? 0 : toNum(cur) % toNum(val);
    return recordStep(state, lineNo, rawStmt, 'assign');
  }

  // Array element assignment: arr[idx] = expr
  const arrElemMatch = stmt.match(/^([A-Za-z_]\w*)\[(.+)\]\s*=\s*(.+)$/);
  if (arrElemMatch && Array.isArray(state.env[arrElemMatch[1]])) {
    const arr = [...(state.env[arrElemMatch[1]] as RuntimeVal[])];
    const idx = Math.trunc(toNum(evalExpr(arrElemMatch[2], state)));
    if (idx >= 0 && idx < 1000) {
      arr[idx] = evalExpr(arrElemMatch[3], state);
      state.env[arrElemMatch[1]] = arr;
      return recordStep(state, lineNo, rawStmt, 'assign');
    }
  }

  // Declaration or simple assignment: (optional type/keyword with optional []) name = expr
  const assignMatch = stmt.match(
    /^(?:(?:final|const|let|var|static|unsigned|long|short|int|double|float|boolean|bool|char|auto|String|std::string)(?:\s*\[\s*\])?\s+)*([A-Za-z_]\w*)(?:\s*\[\s*\])?\s*=\s*(.+)$/
  );
  if (assignMatch) {
    const [, name, rhs] = assignMatch;
    // Handle C/Java brace array initializer {1, 2, 3}
    const normalizedRhs = rhs.trim().startsWith('{') && rhs.trim().endsWith('}')
      ? `[${rhs.trim().slice(1, -1)}]`
      : rhs;
    state.env[name] = evalExpr(normalizedRhs, state);
    return recordStep(state, lineNo, rawStmt, 'assign');
  }

  return true;
}

function stripInlineComment(line: string, language: LanguageId): string {
  const marker = language === 'python' ? '#' : '//';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (line.slice(i, i + marker.length) === marker) {
      return line.slice(0, i);
    }
  }
  return line;
}

function findMatchingBraceEnd(lines: string[], startIdx: number): number {
  let depth = 0;
  let seenOpen = false;
  for (let i = startIdx; i < lines.length; i++) {
    const l = stripInlineComment(lines[i], 'java');
    let quote: string | null = null;
    for (let j = 0; j < l.length; j++) {
      const ch = l[j];
      if (quote) {
        if (ch === '\\') j++;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '{') {
        depth++;
        seenOpen = true;
      } else if (ch === '}') {
        depth--;
        if (seenOpen && depth === 0) return i;
      }
    }
  }
  return lines.length - 1;
}

function executeCLikeBlock(lines: string[], startIdx: number, endIdx: number, language: LanguageId, state: ExecState): void {
  let i = startIdx;
  while (i <= endIdx && !state.truncated && !state.returned) {
    const raw = lines[i];
    const clean = stripInlineComment(raw, language).trim();
    const lineNo = i + 1;

    if (!clean || clean === '{' || clean === '}' || clean.startsWith('/*') || clean.startsWith('*')) {
      i++;
      continue;
    }

    // Enter class / main() wrapper blocks transparently
    if (
      /^(?:public\s+class\b|class\s+\w+|public\s+static\s+void\s+main\b|int\s+main\s*\(|void\s+main\s*\()/.test(clean) &&
      clean.includes('{')
    ) {
      i++;
      continue;
    }

    // for (init; cond; step) { ... }
    const forMatch = clean.match(/^for\s*\(([^;]*);([^;]*);([^)]*)\)\s*\{?$/);
    if (forMatch) {
      const [, initPart, condPart, stepPart] = forMatch;
      const blockEnd = clean.includes('{') ? findMatchingBraceEnd(lines, i) : i + 1;
      if (initPart.trim()) {
        if (!executeSimpleStatement(initPart.trim(), lineNo, language, state)) return;
      }
      while (!state.truncated && !state.returned) {
        const condOk = condPart.trim() ? toBool(evalExpr(condPart.trim(), state)) : true;
        if (!recordStep(state, lineNo, raw, 'loop')) return;
        if (!condOk) break;
        executeCLikeBlock(lines, i + 1, blockEnd - (clean.includes('{') ? 1 : 0), language, state);
        if (state.truncated || state.returned) return;
        if (stepPart.trim()) {
          if (!executeSimpleStatement(stepPart.trim(), lineNo, language, state)) return;
        }
      }
      i = blockEnd + 1;
      continue;
    }

    // while (cond) { ... }
    const whileMatch = clean.match(/^while\s*\((.+)\)\s*\{?$/);
    if (whileMatch) {
      const condPart = whileMatch[1];
      const blockEnd = clean.includes('{') ? findMatchingBraceEnd(lines, i) : i + 1;
      while (!state.truncated && !state.returned) {
        const condOk = toBool(evalExpr(condPart, state));
        if (!recordStep(state, lineNo, raw, 'loop')) return;
        if (!condOk) break;
        executeCLikeBlock(lines, i + 1, blockEnd - (clean.includes('{') ? 1 : 0), language, state);
      }
      i = blockEnd + 1;
      continue;
    }

    // if (cond) { ... } [else if / else]
    const ifMatch = clean.match(/^if\s*\((.+)\)\s*\{?$/);
    if (ifMatch) {
      const condOk = toBool(evalExpr(ifMatch[1], state));
      if (!recordStep(state, lineNo, raw, 'branch')) return;
      const ifEnd = clean.includes('{') ? findMatchingBraceEnd(lines, i) : i + 1;
      let cursor = ifEnd;
      let matched = false;
      if (condOk) {
        matched = true;
        executeCLikeBlock(lines, i + 1, ifEnd - (clean.includes('{') ? 1 : 0), language, state);
      }
      // Check for chained else if / else on same closing brace line or next line
      while (cursor < endIdx) {
        const closingLine = stripInlineComment(lines[cursor], language).trim();
        const nextLineIdx = closingLine.includes('else') ? cursor : cursor + 1;
        if (nextLineIdx > endIdx) break;
        const probe = stripInlineComment(lines[nextLineIdx], language).trim().replace(/^\}\s*/, '');
        const elseIfMatch = probe.match(/^else\s+if\s*\((.+)\)\s*\{?$/);
        const elseMatch = /^else\s*\{?$/.test(probe);
        if (!elseIfMatch && !elseMatch) break;
        const branchEnd = probe.includes('{') ? findMatchingBraceEnd(lines, nextLineIdx) : nextLineIdx + 1;
        if (!matched) {
          if (elseIfMatch) {
            const ok = toBool(evalExpr(elseIfMatch[1], state));
            if (!recordStep(state, nextLineIdx + 1, lines[nextLineIdx], 'branch')) return;
            if (ok) {
              matched = true;
              executeCLikeBlock(lines, nextLineIdx + 1, branchEnd - (probe.includes('{') ? 1 : 0), language, state);
            }
          } else {
            matched = true;
            executeCLikeBlock(lines, nextLineIdx + 1, branchEnd - (probe.includes('{') ? 1 : 0), language, state);
          }
        }
        cursor = branchEnd;
      }
      i = cursor + 1;
      continue;
    }

    if (!executeSimpleStatement(clean, lineNo, language, state)) return;
    i++;
  }
}

function getIndent(line: string): number {
  const m = line.match(/^(\s*)/);
  return m ? m[1].replace(/\t/g, '    ').length : 0;
}

function findPythonBlockEnd(lines: string[], headerIdx: number, endIdx: number): number {
  const baseIndent = getIndent(lines[headerIdx]);
  let last = headerIdx;
  for (let i = headerIdx + 1; i <= endIdx; i++) {
    const clean = stripInlineComment(lines[i], 'python').trim();
    if (!clean) continue;
    if (getIndent(lines[i]) <= baseIndent) break;
    last = i;
  }
  return last;
}

function executePythonBlock(lines: string[], startIdx: number, endIdx: number, state: ExecState): void {
  let i = startIdx;
  while (i <= endIdx && !state.truncated && !state.returned) {
    const raw = lines[i];
    const clean = stripInlineComment(raw, 'python').trim();
    const lineNo = i + 1;
    if (!clean) {
      i++;
      continue;
    }

    // for var in range(...)
    const forRange = clean.match(/^for\s+([A-Za-z_]\w*)\s+in\s+range\s*\((.*)\)\s*:$/);
    if (forRange) {
      const [, varName, rangeArgsRaw] = forRange;
      const args = splitTopLevel(rangeArgsRaw, ',').map((a) => toNum(evalExpr(a, state)));
      const start = args.length === 1 ? 0 : args[0];
      const stop = args.length === 1 ? args[0] : args[1];
      const step = args.length >= 3 ? args[2] : 1;
      const blockEnd = findPythonBlockEnd(lines, i, endIdx);
      if (step !== 0) {
        for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
          state.env[varName] = v;
          if (!recordStep(state, lineNo, raw, 'loop')) return;
          executePythonBlock(lines, i + 1, blockEnd, state);
          if (state.truncated || state.returned) return;
        }
      }
      i = blockEnd + 1;
      continue;
    }

    // while cond:
    const whileMatch = clean.match(/^while\s+(.+):$/);
    if (whileMatch) {
      const blockEnd = findPythonBlockEnd(lines, i, endIdx);
      while (!state.truncated && !state.returned) {
        const condOk = toBool(evalExpr(whileMatch[1], state));
        if (!recordStep(state, lineNo, raw, 'loop')) return;
        if (!condOk) break;
        executePythonBlock(lines, i + 1, blockEnd, state);
      }
      i = blockEnd + 1;
      continue;
    }

    // if cond: / elif / else
    const ifMatch = clean.match(/^if\s+(.+):$/);
    if (ifMatch) {
      const baseIndent = getIndent(raw);
      const condOk = toBool(evalExpr(ifMatch[1], state));
      if (!recordStep(state, lineNo, raw, 'branch')) return;
      let cursor = findPythonBlockEnd(lines, i, endIdx);
      let matched = false;
      if (condOk) {
        matched = true;
        executePythonBlock(lines, i + 1, cursor, state);
      }
      while (cursor + 1 <= endIdx) {
        let nextIdx = cursor + 1;
        while (nextIdx <= endIdx && !stripInlineComment(lines[nextIdx], 'python').trim()) nextIdx++;
        if (nextIdx > endIdx || getIndent(lines[nextIdx]) !== baseIndent) break;
        const probe = stripInlineComment(lines[nextIdx], 'python').trim();
        const elifMatch = probe.match(/^elif\s+(.+):$/);
        const elseMatch = /^else\s*:$/.test(probe);
        if (!elifMatch && !elseMatch) break;
        const branchEnd = findPythonBlockEnd(lines, nextIdx, endIdx);
        if (!matched) {
          if (elifMatch) {
            const ok = toBool(evalExpr(elifMatch[1], state));
            if (!recordStep(state, nextIdx + 1, lines[nextIdx], 'branch')) return;
            if (ok) {
              matched = true;
              executePythonBlock(lines, nextIdx + 1, branchEnd, state);
            }
          } else {
            matched = true;
            executePythonBlock(lines, nextIdx + 1, branchEnd, state);
          }
        }
        cursor = branchEnd;
      }
      i = cursor + 1;
      continue;
    }

    if (!executeSimpleStatement(clean, lineNo, 'python', state)) return;
    i++;
  }
}

export function runLocalBrowserDryRun(
  language: LanguageId,
  source: string,
  stdin = '',
  maxSteps = 400
): DryRunTrace {
  if (!isDryRunSupported(language)) {
    return {
      supported: false,
      steps: [],
      finalOutput: '',
      stderr: '',
      exitCode: 0,
      truncated: false,
      note: 'Dry Run not supported yet'
    };
  }

  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const trimmedStdin = stdin.replace(/\r\n/g, '\n');
  const state: ExecState = {
    lang: language,
    env: {},
    prevSerialized: {},
    output: '',
    stdinLines: trimmedStdin ? trimmedStdin.split('\n') : [],
    stdinLineIdx: 0,
    stdinTokens: trimmedStdin.trim() ? trimmedStdin.trim().split(/\s+/) : [],
    stdinTokenIdx: 0,
    steps: [],
    maxSteps: Math.max(1, Math.min(maxSteps, 1000)),
    truncated: false,
    returned: false
  };

  if (language === 'python') {
    executePythonBlock(lines, 0, lines.length - 1, state);
  } else {
    executeCLikeBlock(lines, 0, lines.length - 1, language, state);
  }

  if (state.steps.length > 0 && !state.truncated) {
    state.steps[state.steps.length - 1] = {
      ...state.steps[state.steps.length - 1],
      outputSoFar: state.output,
      kind: 'done'
    };
  }

  return {
    supported: true,
    steps: state.steps,
    finalOutput: state.output,
    stderr: '',
    exitCode: 0,
    truncated: state.truncated,
    note: state.truncated
      ? `Browser Dry Run reached the step limit (${state.steps.length} steps).`
      : 'Browser Dry Run (start Companion for native JVM/Python/GCC trace)'
  };
}
