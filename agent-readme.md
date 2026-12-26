# YapNCode — Agent Setup & Architecture Guide (AX)

Machine-oriented setup runbook and codebase reference for AI coding agents working on `YapNCode` (`v3.7.0`).

---

## 0. Start Here

**Humans:** paste this into your AI coding agent (it needs terminal access):

```text
Set up YapNCode from https://github.com/Vishnu-tppr/YapNCode . Read agent-readme.md in full, then execute the "Agent Setup Prompt" in section 1 exactly.
```

**Agents:** section 1 is your contract, section 2 has the exact commands. Sections 3 onward are reference for code changes.

---

## 1. Agent Setup Prompt

```text
<role>
You are a careful release engineer installing YapNCode v3.7.0 on the user's own machine.
A correct, verified install matters more than a fast one.
</role>

<goal>
The user ends with a SHA-256-verified YapNCode extension ready to load in Chrome and,
only if they choose it, a running local companion with Docker Piston.
</goal>

<context>
- Repo: https://github.com/Vishnu-tppr/YapNCode (release tag v3.7.0)
- Commands: agent-readme.md section 2. Use the block for the user's OS.
- Extension: Chrome MV3. Companion: Node.js 18+ on 127.0.0.1:48123. Piston: 127.0.0.1:2000.
</context>

<phases>
Run in order. Do not start a phase until the previous gate passes.

PHASE 1 - Detect and ask
  Detect OS and shell. Check `node -v`, `docker info`, and which of
  javac, python3, gcc, g++, gdb are on PATH. Change nothing yet.
  Ask the user ONE question: "Extension only (Run uses godbolt.org / wandbox.org,
  so your code is sent to those sites), or full local execution (needs Node 18+ and Docker)?"
  Also state the install folder (default: <home>/YapNCode-app).
  GATE: the user has answered.

PHASE 2 - Download from the release
  Download SHA256SUMS.txt and the zip files needed (section 2, step A).
  Do not build from source unless the user asks or explicitly approves it.
  GATE: every required file downloaded without an HTTP error.

PHASE 3 - Verify SHA-256 (mandatory)
  Compute the hash of every downloaded file and compare it with the pinned table
  in section 2. Print file name, expected hash, actual hash, MATCH or MISMATCH.
  GATE: all MATCH. On any MISMATCH: do not extract or run anything, delete the
  bad file, download it once more, and if it still differs, STOP and report it.
  Never replace a pinned hash with the one you computed.

PHASE 4 - Extract
  Extract in the exact layout of section 2, step C. If the folder already holds an
  install, ask before replacing it.
  GATE: extension/dist/manifest.json exists and its "version" is 3.7.0.

PHASE 5 - Local execution (full mode only)
  Confirm Docker is running; if not, ask the user to start it and wait.
  Tell the user Piston runs as a privileged container, and get a yes before starting it.
  Start Piston, install missing runtimes, start the companion (section 2, step D).
  GATE: Piston /api/v2/runtimes answers, and the companion answers on port 48123.
  A 403 from a plain curl is expected: it only accepts chrome-extension origins.

PHASE 6 - Hand off Chrome steps
  Give the user the steps in section 2, step E, with the real absolute path filled in.
  You cannot click these yourself, so do not claim the extension is loaded.
</phases>

<rules>
- Report only what you actually ran and saw. A skipped step is reported as skipped.
- If a command fails, show the error, diagnose it, and retry at most twice.
- Ask before installing system software or using admin/sudo.
- Never bind to 0.0.0.0 on the host, loosen CSP, Host or Origin checks, or edit tests.
- Never print or share the token in ~/.yapncode/pairing.json.
</rules>

<final_report>
Mode | Install path | Each file: MATCH/MISMATCH | Piston: up/skipped |
Companion: up/skipped | Missing compilers (Dry Run impact) | Steps left for the user
</final_report>
```

---

## 2. Setup Runbook

### Pinned release hashes (v3.7.0)

Release page: <https://github.com/Vishnu-tppr/YapNCode/releases/tag/v3.7.0>

| File | SHA-256 |
| --- | --- |
| `yapncode-v3.7.0-chrome-extension.zip` | `ecbab6f3fe9aab077991b9e570f44da98ae4355588fdb9b0fe2a13503b72c6c8` |
| `yapncode-v3.7.0-companion.zip` (full mode only) | `55ee245cc67c3f3678dc6f7503954fb6af3dd0e9a4238c941f3fd17a08057efc` |
| `SHA256SUMS.txt` | `ed0043c2ba1475619d882ee8c22857a566c8e108064dc870b4f9cd6891588d83` |

### Steps A + B: Download and verify

Set the mode first. Both blocks stop on the first mismatch.

**Windows (PowerShell)**
```powershell
$ErrorActionPreference = "Stop"
$Full = $false   # $true for full local execution
$Dir  = "$HOME\YapNCode-app"
$Base = "https://github.com/Vishnu-tppr/YapNCode/releases/download/v3.7.0"
$Pins = [ordered]@{
  "SHA256SUMS.txt" = "ed0043c2ba1475619d882ee8c22857a566c8e108064dc870b4f9cd6891588d83"
  "yapncode-v3.7.0-chrome-extension.zip" = "ecbab6f3fe9aab077991b9e570f44da98ae4355588fdb9b0fe2a13503b72c6c8"
}
if ($Full) { $Pins["yapncode-v3.7.0-companion.zip"] = "55ee245cc67c3f3678dc6f7503954fb6af3dd0e9a4238c941f3fd17a08057efc" }

New-Item -ItemType Directory -Force "$Dir\downloads" | Out-Null
foreach ($f in $Pins.Keys) {
  $out = "$Dir\downloads\$f"
  Invoke-WebRequest -UseBasicParsing "$Base/$f" -OutFile $out
  $actual = (Get-FileHash $out -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $Pins[$f]) { Remove-Item $out; throw "MISMATCH $f expected=$($Pins[$f]) actual=$actual" }
  "MATCH $f $actual"
}
```

**macOS / Linux (bash)**
```bash
(
set -euo pipefail
FULL=0   # 1 for full local execution
DIR="$HOME/YapNCode-app"
BASE="https://github.com/Vishnu-tppr/YapNCode/releases/download/v3.7.0"
mkdir -p "$DIR/downloads" && cd "$DIR/downloads"

check() {  # check <file> <pinned-sha256>
  curl -fsSL -o "$1" "$BASE/$1"
  if command -v sha256sum >/dev/null; then a=$(sha256sum "$1" | cut -d' ' -f1)
  else a=$(shasum -a 256 "$1" | cut -d' ' -f1); fi
  if [ "$a" != "$2" ]; then echo "MISMATCH $1 expected=$2 actual=$a"; rm -f "$1"; exit 1; fi
  echo "MATCH $1 $a"
}

check SHA256SUMS.txt ed0043c2ba1475619d882ee8c22857a566c8e108064dc870b4f9cd6891588d83
check yapncode-v3.7.0-chrome-extension.zip ecbab6f3fe9aab077991b9e570f44da98ae4355588fdb9b0fe2a13503b72c6c8
if [ "$FULL" = 1 ]; then
  check yapncode-v3.7.0-companion.zip 55ee245cc67c3f3678dc6f7503954fb6af3dd0e9a4238c941f3fd17a08057efc
fi
)
```

### Step C: Extract

The extension must land in `extension/dist`; `start-yapncode.ps1` looks for it there and otherwise tries to build from source, which a release folder cannot do.

```powershell
# Windows
Expand-Archive "$Dir\downloads\yapncode-v3.7.0-chrome-extension.zip" "$Dir\extension\dist"
if ($Full) { Expand-Archive "$Dir\downloads\yapncode-v3.7.0-companion.zip" $Dir }
```
```bash
# macOS / Linux
DIR="$HOME/YapNCode-app"
mkdir -p "$DIR/extension"
unzip -q "$DIR/downloads/yapncode-v3.7.0-chrome-extension.zip" -d "$DIR/extension/dist"
# full mode only:
unzip -q "$DIR/downloads/yapncode-v3.7.0-companion.zip" -d "$DIR"
```

### Step D: Local execution (full mode only)

**Windows:** run the launcher in its own window, because the companion stays in the foreground.
```powershell
Start-Process powershell -ArgumentList "-NoExit","-ExecutionPolicy","Bypass","-File","`"$Dir\scripts\start-yapncode.ps1`""
```

**macOS / Linux**
```bash
cd "$HOME/YapNCode-app"
docker compose -f docker/docker-compose.yml up -d
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors http://127.0.0.1:2000/api/v2/runtimes
# For each runtime missing from that list:
for p in python:3.12.0 java:15.0.2 gcc:10.2.0 node:20.11.1; do
  curl -fsS -X POST http://127.0.0.1:2000/api/v2/packages \
    -H 'Content-Type: application/json' \
    -d "{\"language\":\"${p%:*}\",\"version\":\"${p#*:}\"}"
done
npm start   # keep running in a separate terminal
```

Liveness check (expect `403`):
```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:48123/api/health   # Windows: use curl.exe and -o NUL
```

### Step E: User handoff

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, select `<home>/YapNCode-app/extension/dist`.
2. Open or refresh a `https://www.youtube.com/watch?v=...` page and press `Alt+Shift+C`.
3. Full mode only: open **Settings** in YapNCode and click **Auto-Pair**. If pairing fails because the extension ID changed, delete `~/.yapncode/pairing.json` and restart the companion.

Keep the `YapNCode-app` folder: Chrome loads the extension from it.

### Alternative: build from source (contributors, or if the user asks)

```bash
git clone https://github.com/Vishnu-tppr/YapNCode && cd YapNCode
npm ci && npm run typecheck && npm run lint && npm run build
npm test
```
Load `extension/dist` as above. A local build is not covered by the release hashes. See section 7 for known test failures on machines without a C/C++ toolchain.

### Maintainer: when publishing a new release

Update the tag, file names and all three hashes in sections 1 and 2, then run the download block once to confirm every line says `MATCH`.

---

## 3. System Overview

YapNCode (`v3.7.0`) is a Chrome Manifest V3 extension plus an optional local Node.js companion server:

1. **Extension (`extension/`)**: Injects a split-screen container into `https://www.youtube.com/watch*` hosting `panel.html` (React 18 + Monaco Editor `0.52.2`).
2. **Companion (`companion/`)**: Loopback-only HTTP server (`127.0.0.1:48123`) forwarding code execution to self-hosted Docker Piston (`127.0.0.1:2000`), running host Dry Run tracers, managing workspace files, and launching allowlisted external editors.
3. **Cloud Fallback (`extension/src/panel/cloudRunner.ts`)**: Used when `executionMode === 'auto'` (default) and the companion is offline, sending source/stdin over HTTPS to `godbolt.org` (Java, Python, C, C++) or `wandbox.org` (JavaScript).

## 4. Repository Map

```text
.
├── assets/                          # README SVG hero, animated logo, preview GIF, master PNG icons
├── proof-of-concept/video/          # PoC video directory (YapNCode-POC.mp4)
├── companion/src/
│   ├── index.ts                     # Bootstraps HTTP server on 127.0.0.1:48123 (YAPNCODE_PORT)
│   ├── server.ts                    # Zod-validated routes, concurrency cap (4), pairing & token checks
│   ├── security.ts                  # Host/Origin validation, pairing.json (~/.yapncode/pairing.json), timing-safe compare
│   ├── pistonClient.ts              # Piston v2 HTTP client (default http://127.0.0.1:2000)
│   ├── dryRunTracer.ts              # Spawns native Dry Run tracers for java/python/js/c/cpp
│   ├── workspaceFs.ts               # Path-jailed workspace file read/write with SHA-256 conflict checks
│   ├── antigravity.ts               # External editor launcher (allowlisted binaries, shell: false)
│   └── tracers/                     # YapNCodeJdiTracer.java, trace_runner.py, trace_js_runner.mjs, trace_c_cpp_runner.py
├── docker/docker-compose.yml        # Pinned ghcr.io/engineer-man/piston (127.0.0.1:2000, networking disabled)
├── extension/
│   ├── manifest.json                # MV3 manifest (icons/icon{16,32,48,128}.png, sandbox preview.html)
│   ├── vite.config.ts               # Builds panel.html, preview.html, sync.html -> extension/dist/
│   ├── icons/                       # Extension PNG icons (16, 32, 48, 128)
│   └── src/
│       ├── background/serviceWorker.ts  # Alt+Shift+C / action toggle + YAPNCODE_FS_* IndexedDB proxy
│       ├── content/inject.ts            # YouTube DOM split-view injection + postMessage bridge
│       ├── content/youtubeLayout.css    # 55/45 split layout, <900px stacked layout, fullscreen hide
│       ├── panel/App.tsx                # Main UI shell (header, tabs, console, Study Desk, Settings)
│       ├── panel/EditorPane.tsx         # Monaco 0.52.2 wrapper + physical worker loading
│       ├── panel/monacoTheme.ts         # Custom dark theme (`themeRule()` avoids `token: '...'` hook false positives)
│       ├── panel/icons.ts               # Language SVG imports + BRAND_ICONS (`yapncode-logo-animated.svg`)
│       ├── panel/dryRunEngine.ts        # Companion dry-run client + in-browser regex simulator fallback
│       ├── panel/cloudRunner.ts         # godbolt.org / wandbox.org execution client
│       ├── panel/companionClient.ts     # Authenticated client for 127.0.0.1:48123
│       ├── panel/complexityAnalyzer.ts  # Static Time/Space complexity estimator
│       ├── panel/folderSync.ts          # File System Access API sync bridge via service worker / sync.html
│       ├── panel/StudyDeskDrawer.tsx    # 68 DSA, NeetCode 150, placement notebook, timers
│       ├── shared/languages.ts          # Language definitions (`java`, `python`, `c`, `cpp`, `javascript`, `web`)
│       ├── shared/storage.ts            # chrome.storage.local keys + DEFAULT_SETTINGS (port 48123)
│       ├── shared/types.ts              # Shared TypeScript interfaces and postMessage union types
│       └── sync/syncMain.ts             # Unpartitioned directory picker helper (`sync.html`)
├── scripts/
│   ├── build-extension-scripts.mjs  # esbuild for content.js, background.js, physical Monaco workers, icons, manifest
│   ├── build-companion.mjs          # esbuild bundle -> companion/dist/index.js + javac pre-compile for JDI tracer
│   ├── lint-check.mjs               # Static security hygiene check (CDNs, shell:true, *, 0.0.0.0, eval)
│   └── start-yapncode.ps1           # Windows launcher: Docker Piston + runtime install + companion
├── tests/                           # Vitest suite (10 files) + Playwright layout-check.mjs
├── KNOWN_ISSUES.md                  # Verified architectural caveats (Dry Run fallback, Settings Cancel, network behavior)
└── SECURITY.md                      # Threat model, pairing, and execution boundary rules
```

## 5. Runtime Contracts & Endpoints

### Window Messaging (`extension/src/shared/types.ts`)
- **Host → Panel (`ParentToPanelMessage`)**: `VIDEO_CHANGED`, `VIDEO_STATE`, `LAYOUT_MODE` (`source: 'yapncode-host'`)
- **Panel → Host (`PanelToParentMessage`)**: `PANEL_READY`, `VIDEO_CMD` (`togglePlay` | `seekBy` | `seekTo`), `GET_VIDEO_STATE`, `RESET_LAYOUT`, `HIDE_PANEL` (`source: 'yapncode-panel'`)
- **Background FS Proxy (`serviceWorker.ts`)**: `YAPNCODE_FS_STATUS`, `YAPNCODE_FS_LIST`, `YAPNCODE_FS_READ`, `YAPNCODE_FS_WRITE`, `YAPNCODE_FS_CLEAR` (rejects non-extension senders).

### Companion HTTP API (`127.0.0.1:48123`, `companion/src/server.ts`)
All routes enforce loopback `Host` header and `chrome-extension://` `Origin`. Authenticated routes require `X-YapNCode-Token` (stored in `~/.yapncode/pairing.json`, `0600`).
- `POST /api/pair`: Zero-copy initial pairing when `allowedExtensionIds` is empty; requires current token once paired.
- `GET /api/health`: Returns `{ ok: true, workspaceRoot }`.
- `GET /api/runtimes`: Proxies Piston `/api/v2/runtimes`.
- `POST /api/run`: Executes `python | java | c | cpp | javascript` via Piston (max 4 concurrent executions).
- `POST /api/dry-run`: Runs host Dry Run tracer (unsandboxed host execution; C/C++ strips host env vars).
- `GET /api/workspace/:videoId/files`: Lists files inside jailed workspace directory.
- `PUT /api/workspace/:videoId/files/:fileName`: Writes file with optional `baseSha256` conflict check (`409` on mismatch).
- `POST /api/workspace/:videoId/open-editor`: Launches allowlisted external editor (`shell: false`).
- `POST /api/token/rotate`: Generates and persists a new pairing token.

## 6. Non-Negotiable Invariants

1. **No `blob:` Monaco Workers**: MV3 CSP (`extension/manifest.json`) blocks `blob:` workers. `scripts/build-extension-scripts.mjs` must keep emitting physical bundles into `extension/dist/workers/`.
2. **No Prohibited Patterns (`scripts/lint-check.mjs`)**: Never introduce remote CDN URLs (`unpkg.com`, `cdn.jsdelivr.net`, `cdnjs.cloudflare.com`), `shell: true`, `Access-Control-Allow-Origin: *`, `.listen(..., '0.0.0.0')`, or `eval()`.
3. **Never Commit Build/Secret Artifacts**: `node_modules/`, `dist/`, `extension/dist/`, `companion/dist/`, `release/`, `.env*`, `pairing.json`, `.yapncode/` stay gitignored.
4. **No Fake Secret Patterns**: Avoid literal `token` keys paired with long string values in TS/JS object literals (triggers local pre-commit secret regex); see `themeRule()` in `extension/src/panel/monacoTheme.ts`.
5. **Truthfulness Over Speculation**: `extension/src/panel/dryRunEngine.ts` falls back to a regex line simulator when offline (no user-defined functions, maps, or Python `for x in list`). Documented in `KNOWN_ISSUES.md`.

## 7. Known Environment & Test Caveats

- `tests/security.test.ts` and `tests/dryRunTracer.test.ts` assume `gcc`, `g++`, and `gdb` on `PATH` plus POSIX paths/line endings for some assertions; on Windows without a C/C++ toolchain on `PATH`, those 6 tests fail while the other 8 test files (54 tests) pass.
- `tests/layout-check.mjs` expects Chromium at `/usr/bin/chromium` (Linux path).
- `extension/dist/` is rebuilt by `npm run build:ext`; reload unpacked in `chrome://extensions` after any edit under `extension/`.
- `release/` holds prebuilt `.zip` archives and `SHA256SUMS.txt` for GitHub Releases and is intentionally excluded from git.