# Known Issues (YapNCode v3.7.0)

This document logs verified bugs, quirks, and architectural limitations discovered during launch-media auditing. App source code was not modified when logging these issues.

## 1. In-browser Dry Run fallback is a regex simulator, not a true interpreter
- **Area:** `extension/src/panel/dryRunEngine.ts` (`runLocalBrowserDryRun`, lines 1033–1093), `extension/src/panel/ConsolePane.tsx:160-174`, `extension/src/panel/App.tsx:1193-1232`
- **Severity:** Medium (accuracy / launch-claim limitation — **excluded from launch media**)
- **Behavior:** When the local companion is offline (and synchronously at 0 ms before the native companion trace finishes), Dry Run falls back to a CSP-safe, line-oriented regex simulator with a single flat global scope (`env: Record<string, RuntimeVal>`) supporting only `number | string | boolean | RuntimeVal[]` (`dryRunEngine.ts:122, 126`).
  - **What works:** Simple loops, conditionals, arithmetic, 1D arrays, and basic `print` / `println` / `console.log` / `printf` / `cout` statements.
  - **Where it simulates, guesses, or breaks:**
    - **No user-defined functions or call stack:** `def` / method headers are silently ignored (`executeSimpleStatement:771`), calls like `fib(5)` fall through `evalExpr:541` returning the literal string `"fib(5)"`, and any `return` statement sets global `state.returned = true` (`:647-650`) and halts the entire trace.
    - **No objects, maps, dicts, sets, or pointers:** Methods like `map.put()`, `arr.push()`, or `dict.get()` are not implemented and fall through as literal strings.
    - **Python iteration limitation:** `executePythonBlock:954` only matches `for <var> in range(...)`; iterating over lists, strings, or `enumerate()` is silently skipped.
    - **Missing control flow & operators:** `break`, `continue`, `do-while`, `switch`, ternary `a ? b : c`, `for-each`, bitwise/shift operators (`&`, `|`, `^`, `<<`, `>>`), and `**` are unsupported and silently skipped or returned as literal strings.
    - **Coerced equality:** `==` / `===` compares `String(left) === String(right)` (`:384-387`).
    - **Always reports success:** Returns `exitCode: 0` and `stderr: ''` (`:1086-1087`) even on syntax errors or unsupported constructs.
- **Workaround:** Start the optional local companion (`npm run start:companion` or `scripts/start-codealong.ps1`) with native compilers (`java`, `python3`, `node`, `gcc`, `g++`) for real execution traces.

## 2. Settings `Cancel` does not roll back Editor changes (or live sound preview)
- **Area:** `extension/src/panel/SettingsModal.tsx`, `extension/src/panel/App.tsx:1882`
- **Severity:** Low (UX inconsistency)
- **Behavior:** Controls inside the **Editor** section (Font Size, Minimap Enabled, Minimap Autohide, Cursor Blinking, Cursor Smooth Caret Animation, Word Wrap, and Reset Editor Settings) call `applyEditorPatch` (`SettingsModal.tsx:138-145`), which invokes `onSave(next)` immediately for live preview. Clicking **Cancel** (`SettingsModal.tsx:466`) only calls `onClose()` and does **not** revert those already-persisted Editor changes.
- **Comparison:** Execution Engine (`:192`), External Editor Executable (`:207`), Sound Effects (`:403`), Sound Volume (`:427`), and Two-Way Disk Sync (`:449`) buffer in local `draft` state until **Save Settings** (`:469-479`) is clicked. Note that Sound Effects (`:401`) and Sound Volume (`:425`) also mutate the live `soundEngine` instance immediately without rolling back on Cancel.
- **Repro Steps:**
  1. Open **Settings** on a YouTube watch page.
  2. Change **Editor: Font Size** (e.g., `14` → `20`) or toggle **Minimap: Enabled**.
  3. Change **Execution Engine** or **Two-Way Disk Sync**.
  4. Click **Cancel** (or press `Escape`).
  5. Reopen **Settings**: Font Size / Minimap changes persisted, while Execution Engine / Two-Way Disk Sync reverted.
- **Workaround:** Use **Reset editor settings** or manually restore the previous Editor values.

## 3. Execution & Network Reality (No Unproven Offline / Local-First Claims)
- **Area:** `extension/manifest.json:16-19, 45`, `extension/src/shared/storage.ts:30`, `extension/src/panel/cloudRunner.ts:135, 201`
- **Behavior:**
  - YapNCode docks exclusively inside `https://www.youtube.com/*` watch pages, so the extension as a whole is **not** offline-ready.
  - Default `executionMode` is `'auto'`. Unless the optional local companion and Docker Piston container (`127.0.0.1:2000`) are running, clicking **Run** sends source code and `stdin` over HTTPS POST to third-party public runners: `https://godbolt.org/api/compiler/{compiler}/compile` (Java, Python, C, C++) or `https://wandbox.org/api/compile.json` (JavaScript).
  - **What is genuinely local:** Bundled Monaco editor & workers (`EditorPane.tsx:8-27`), bundled fonts (`PlusJakartaSans`, `DMSans`), voice MP3 assets, `chrome.storage.local` workspaces, File System Access API folder sync, and code execution when explicitly switched to **Local Piston Companion Only (`127.0.0.1`)** with Docker + companion running.
