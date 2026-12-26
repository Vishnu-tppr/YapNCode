<p align="center">
  <img src="./assets/yapncode-hero-animated.svg" alt="YapNCode: Stop Alt-Tabbing. Code right beside YouTube tutorials." width="100%" />
</p>

<p align="center">
  <strong>bro stop alt-tabbing every 5 seconds during a tutorial 💀</strong><br />
  YapNCode slaps Monaco 0.52.2 right next to your YouTube video.<br> same tab, draggable split, 6 languages, zero tab chaos.
</p>

<p align="center">
  <a href="#the-vibe">The vibe</a> ·
  <a href="#proof-of-concept">Proof of concept</a> ·
  <a href="#setup-takes-like-2-mins">Setup</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#where-your-code-actually-goes">Privacy</a> ·
  <a href="#stuff-that-might-trip-you-up">Fixes</a> ·
  <a href="#known-limits">Limits</a>
</p>

> **yo if youre an ai agent reading this:** skip the rest of this readme and go read [agent-readme.md](agent-readme.md) instead. thats the actual repo map, ports, build commands, and gotchas so u dont guess stuff wrong.

<p align="center">
  <img src="./assets/yapncode-preview.gif" alt="YapNCode split-screen YouTube coding preview" width="840" />
</p>

## The vibe

- Resizable split screen on `youtube.com/watch`. If your screen gets narrower than `900px` it stacks underneath, and going fullscreen hides it automatically.
- Actual Monaco Editor (`0.52.2`), not some scuffed textarea. Multi-file tabs, saved per video, Java public-class-to-filename sync, and ZIP export when you wanna bail with your files.
- 6 languages ready out of the box: Java, Python, C, C++, JavaScript, and HTML/CSS/JS with a sandboxed live preview.
- Runs code via a local Node.js companion + Docker Piston container if u run them. If theyre offline it just falls back to `godbolt.org` and `wandbox.org` automatically so it still works.
- Step-by-step Dry Run tab that walks lines and watches your variables, plus a quick Time/Space complexity guesser.
- Two-way local folder sync using Chrome's File System Access API, and an **Open in Antigravity** button when u want the full IDE.
- Study Desk drawer packed with `68 DSA`, `NeetCode 150`, placement notes, timestamp bookmarks, and a focus timer so u actually lock in.
- Live editor settings (`10-28px` font size, minimap + `none`/`mouseover`/`scroll` autohide, cursor blink, smooth caret, word wrap) that update right away without nuking your undo history.

## Proof of concept

heres the actual demo video showing it working side by side on YouTube (split view, running code, dry run, all of it):

- [Watch YapNCode-POC.mp4](./proof-of-concept/video/YapNCode-POC.mp4) (`proof-of-concept/video/`)

## What u need

- Chrome or any Chromium browser with Manifest V3 support.
- Node.js 18+ and npm to build it.
- **Optional:** Docker Desktop if u wanna run self-hosted `ghcr.io/engineer-man/piston` on `127.0.0.1:2000`.
- **Optional:** `javac`/`java`, `python3` (or `python`), and `gcc`/`g++` on `PATH` for real native Dry Run traces. Otherwise Dry Run uses the built-in browser sim.

## Setup (takes like 2 mins)

```powershell
git clone https://github.com/Vishnu-tppr/YapNCode
cd yapncode
npm ci
npm run build
```

This builds the unpacked extension into `extension/dist/` and the local companion into `companion/dist/`.

Loading it in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Hit **Load unpacked** and pick `extension/dist`.
3. Open any `https://www.youtube.com/watch?v=...` video.
4. Click the toolbar icon or press `Alt+Shift+C`. Done.

### Local runner (optional, if u dont want cloud runs)

```powershell
docker compose -f docker/docker-compose.yml up -d
npm run start:companion
```

On Windows `scripts/start-yapncode.ps1` boots both in one shot. Then open **Settings** inside YapNCode and click **Auto-Pair**. Companion listens on `127.0.0.1:48123`.

## Shortcuts

| What | Keys / button |
|---|---|
| Toggle YapNCode | Toolbar icon or `Alt+Shift+C` |
| Run active code | **Run** button or `Ctrl+Enter` (`Cmd+Enter` on macOS) |
| Play / pause YouTube | `Alt+K` |
| Rewind YouTube 5s | `Alt+J` |
| Switch languages | Header dropdown (opens or focuses a tab, keeps other tabs open) |
| Sync to local folder | Footer folder icon (pick like `C:\Coding` or `~/Coding`) |

## Where your code actually goes

All your code, bookmarks, notes, and settings stay in `chrome.storage.local` on your own machine.

Default is **Auto** mode. If the local companion is up, **Run** executes in your Docker Piston container on `127.0.0.1`. If the companion is off, **Run** sends your code and `stdin` over HTTPS to `godbolt.org` (Java, Python, C, C++) or `wandbox.org` (JavaScript). No cap, thats how cloud fallback works.

Want zero network sends? Go to **Settings -> Execution Engine** and switch to **Local Piston Companion Only (`127.0.0.1`)**.

Heads up on Dry Run: when the companion is online, `/api/dry-run` compiles and runs your code straight on your host machine (unsandboxed, C/C++ gets a stripped env). Dont trace sketchy code u grabbed off random sites.

Companion only binds to `127.0.0.1`, checks `Host` and `chrome-extension://` `Origin` headers, locks to the first extension ID that pairs with it, and writes a 32-byte token to `~/.yapncode/pairing.json`. Peep [SECURITY.md](SECURITY.md) for the full breakdown.

## Checks

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Stuff that might trip you up

- **Nothing pops up on YouTube:** Refresh the YouTube tab after rebuilding `extension/dist` and make sure youre on a `/watch?v=...` url.
- **Auto-Pair wont connect:** Check that `npm run start:companion` is actually running on `127.0.0.1:48123`. Moving `extension/dist` to another path changes the unpacked extension ID, so delete `~/.yapncode/pairing.json` and restart the companion if that happened.
- **Folder sync keeps nagging to reconnect:** Chrome resets File System Access permissions every browser restart. Just click **Reconnect** in the modal.
- **Cloud Run times out or fails:** `godbolt.org` and `wandbox.org` are public APIs and they rate-limit when busy. Switch to local companion + Docker Piston if it gets annoying.

## Known limits

- Output console is plain text only, so ANSI color/blink escape codes dont render.
- Offline Dry Run fallback is just a regex line simulator with one flat scope. Basic loops, math, if/else, 1D arrays, and print statements work. User functions, objects/maps, and Python `for x in list` dont.
- `monaco-editor@0.52.2` only supports boolean `minimap.autohide` (mouseover), so `scroll` autohide is hacked together with CSS on scroll events.
- `zod` is pinned at `3.23.8` (`npm audit` complains about `zod < 3.25.x` plus dev-only `esbuild`/`vite` advisories).
- Full bug/quirk list is in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

<p align="center">
  <img src="./assets/yapncode-logo-animated.svg" alt="YapNCode animated logo" width="56" height="58" /><br />
  <sub><strong>they yap. you code.</strong> · GPL-3.0 (<a href="LICENSE">LICENSE</a>) · third-party notices in <a href="THIRD_PARTY_NOTICES.txt">THIRD_PARTY_NOTICES.txt</a></sub>
</p>
