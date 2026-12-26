#!/usr/bin/env node
/**
 * Real JavaScript Dry-Run Tracer using Node's built-in V8 Inspector (CDP Debugger).
 * Executes user code line-by-line in a real V8 context with captured stdout/stdin,
 * recording exact line numbers, local variables, changed variables, and outputSoFar.
 */
import fs from 'node:fs';
import inspector from 'node:inspector';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

function parseArgs(argv) {
  const opts = {
    source: '',
    stdinFile: '',
    maxSteps: 400,
    timeoutMs: 5000
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--source') opts.source = argv[++i] || '';
    else if (a === '--stdin-file') opts.stdinFile = argv[++i] || '';
    else if (a === '--max-steps') opts.maxSteps = Math.max(1, parseInt(argv[++i] || '400', 10));
    else if (a === '--timeout-ms') opts.timeoutMs = Math.max(500, parseInt(argv[++i] || '5000', 10));
  }
  return opts;
}

function formatRemoteObject(obj) {
  if (!obj) return 'undefined';
  if (obj.type === 'undefined') return 'undefined';
  if (obj.subtype === 'null') return 'null';
  if (obj.type === 'string') {
    const s = String(obj.value ?? '');
    return s.length > 60 ? JSON.stringify(s.slice(0, 57) + '...') : JSON.stringify(s);
  }
  if (obj.type === 'number' || obj.type === 'boolean' || obj.type === 'bigint') {
    return String(obj.value ?? obj.description ?? '');
  }
  if (obj.type === 'function') {
    return '[Function]';
  }
  if (obj.preview && Array.isArray(obj.preview.properties)) {
    if (obj.subtype === 'array') {
      const items = obj.preview.properties.map((p) =>
        p.type === 'string' ? JSON.stringify(p.value) : String(p.value ?? p.type)
      );
      return `[${items.join(', ')}${obj.preview.overflow ? ', ...' : ''}]`;
    }
    const entries = obj.preview.properties.map((p) => {
      const v = p.type === 'string' ? JSON.stringify(p.value) : String(p.value ?? p.type);
      return `${p.name}: ${v}`;
    });
    return `{${entries.join(', ')}${obj.preview.overflow ? ', ...' : ''}}`;
  }
  return String(obj.description ?? obj.type);
}

const opts = parseArgs(process.argv);
const rawSource = fs.readFileSync(opts.source, 'utf8');
const sourceLines = rawSource.replace(/\r\n/g, '\n').split('\n');
const stdinText = opts.stdinFile && fs.existsSync(opts.stdinFile)
  ? fs.readFileSync(opts.stdinFile, 'utf8')
  : '';
const stdinLines = stdinText.length > 0 ? stdinText.replace(/\r\n/g, '\n').split('\n') : [];
let stdinIdx = 0;

let capturedStdout = '';
let capturedStderr = '';
const steps = [];
let truncated = false;
let prevVars = {};
const startedAt = Date.now();

const userFilename = path.resolve(opts.source);
const userFileUrl = pathToFileURL(userFilename).href;

// Synchronous CDP session in-process
const session = new inspector.Session();
session.connect();

function postSync(method, params = {}) {
  let result = null;
  let error = null;
  session.post(method, params, (err, res) => {
    error = err;
    result = res;
  });
  if (error) throw error;
  return result;
}

const SKIP_NAMES = new Set([
  'console', 'process', 'Buffer', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
  'require', 'module', 'exports', '__filename', '__dirname', 'global', 'globalThis',
  'readline', 'prompt', '__ca_stdin', '__ca_readLine', 'arguments', 'this'
]);

let userScriptId = null;

session.on('Debugger.scriptParsed', (msg) => {
  const { scriptId, url } = msg.params;
  if (url === userFilename || url === userFileUrl) {
    userScriptId = scriptId;
  }
});

session.on('Debugger.paused', (msg) => {
  const frames = msg.params.callFrames || [];
  const top = frames[0];
  if (!top) {
    session.post('Debugger.resume');
    return;
  }

  const isUserFrame =
    (userScriptId && top.location.scriptId === userScriptId) ||
    top.url === userFilename ||
    top.url === userFileUrl;

  if (!isUserFrame) {
    session.post('Debugger.stepOut');
    return;
  }

  if (Date.now() - startedAt > opts.timeoutMs || steps.length >= opts.maxSteps) {
    truncated = true;
    session.post('Debugger.setBreakpointsActive', { active: false });
    session.post('Debugger.resume');
    return;
  }

  // Line numbers in V8 are 0-based; wrapper adds 1 leading line ("debugger;\n")
  const rawLine = top.location.lineNumber; // 0-based in wrapped code
  const userLine = rawLine; // line 0 is "debugger;", line 1 is user line 1!

  if (userLine >= 1 && userLine <= sourceLines.length) {
    const vars = {};
    for (const scope of top.scopeChain || []) {
      if (scope.type !== 'local' && scope.type !== 'block' && scope.type !== 'script' && scope.type !== 'closure') {
        continue;
      }
      if (!scope.object?.objectId) continue;
      try {
        const props = postSync('Runtime.getProperties', {
          objectId: scope.object.objectId,
          ownProperties: true,
          generatePreview: true
        });
        for (const prop of props?.result || []) {
          if (!prop.enumerable && scope.type === 'global') continue;
          if (SKIP_NAMES.has(prop.name) || prop.name.startsWith('__ca_')) continue;
          if (!prop.value || prop.value.type === 'function') continue;
          if (!(prop.name in vars)) {
            vars[prop.name] = formatRemoteObject(prop.value);
          }
        }
      } catch {
        // ignore inaccessible scope
      }
    }

    const changedVars = [];
    for (const [k, v] of Object.entries(vars)) {
      if (!(k in prevVars) || prevVars[k] !== v) {
        changedVars.push(k);
      }
    }
    prevVars = { ...vars };

    const codeLine = (sourceLines[userLine - 1] || '').trim();
    if (codeLine) {
      steps.push({
        step: steps.length + 1,
        line: userLine,
        code: codeLine,
        method: top.functionName || '<script>',
        className: 'JavaScript',
        vars,
        changedVars,
        outputSoFar: capturedStdout
      });
    }
  }

  session.post('Debugger.stepInto');
});

let exitCode = 0;

try {
  postSync('Debugger.enable');
  postSync('Debugger.setPauseOnExceptions', { state: 'none' });

  const customConsole = {
    log: (...args) => {
      capturedStdout += args.map((a) => { if (typeof a === 'string') return a; try { return JSON.stringify(a) ?? String(a); } catch { return String(a); } }).join(' ') + '\n';
    },
    error: (...args) => {
      capturedStderr += args.map((a) => { if (typeof a === 'string') return a; try { return JSON.stringify(a) ?? String(a); } catch { return String(a); } }).join(' ') + '\n';
    },
    warn: (...args) => {
      capturedStderr += args.map((a) => { if (typeof a === 'string') return a; try { return JSON.stringify(a) ?? String(a); } catch { return String(a); } }).join(' ') + '\n';
    }
  };

  const readLine = () => {
    if (stdinIdx >= stdinLines.length) return '';
    return stdinLines[stdinIdx++];
  };

  // Provide fs.readFileSync(0, 'utf8') shim for competitive-programming JS scripts
  const sandboxFs = {
    readFileSync: (fd, enc) => {
      if (fd === 0) return enc ? stdinText : Buffer.from(stdinText, 'utf8');
      throw new Error('Only stdin (fd 0) is allowed in Dry Run');
    }
  };

  const sandboxRequire = (mod) => {
    if (mod === 'fs' || mod === 'node:fs') return sandboxFs;
    return undefined;
  };

  const context = vm.createContext({
    console: customConsole,
    readline: readLine,
    prompt: readLine,
    require: sandboxRequire,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Date,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite
  });

  // Prepend `debugger;\n` so user line 1 maps directly to V8 line 1!
  const wrappedCode = `debugger;\n${rawSource}\n`;
  const script = new vm.Script(wrappedCode, { filename: userFilename });
  script.runInContext(context, { timeout: opts.timeoutMs });

  // Capture final output on last step if output was printed on the final line
  if (steps.length > 0 && steps[steps.length - 1].outputSoFar !== capturedStdout) {
    steps.push({
      step: steps.length + 1,
      line: steps[steps.length - 1].line,
      code: '(program finished)',
      method: '<script>',
      className: 'JavaScript',
      vars: { ...prevVars },
      changedVars: [],
      outputSoFar: capturedStdout
    });
  }
} catch (err) {
  exitCode = 1;
  capturedStderr += (err && err.stack ? err.message : String(err)) + '\n';
} finally {
  try {
    session.post('Debugger.disable');
    session.disconnect();
  } catch {
    // ignore
  }
}

const payload = {
  supported: true,
  steps,
  finalOutput: capturedStdout,
  stderr: capturedStderr.trim(),
  exitCode: truncated && exitCode === 0 ? 0 : exitCode,
  truncated
};

process.stdout.write(JSON.stringify(payload));
