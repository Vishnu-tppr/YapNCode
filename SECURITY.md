# Security Policy

## Local Execution Model

YapNCode runs code in three ways depending on the **Execution Engine** setting:

1. **Local Piston Companion (127.0.0.1):** Runs code inside a self-hosted Piston Docker container via the local Node.js companion server.
   - Binds strictly to `127.0.0.1`.
   - Enforces `Host` header validation (`127.0.0.1` / `localhost`) to block DNS rebinding.
   - Requires a `chrome-extension://` `Origin` header and locks to the first paired extension ID.
   - Uses a 32-byte random pairing token stored in `~/.yapncode/pairing.json` (`0600` permissions) and compared in constant time. Once paired, `POST /api/pair` requires the current valid token.
   - Caps concurrent `/api/run` and `/api/dry-run` requests and limits tracer stdout/stderr streams to 1 MB.
   - Restricts the external editor launcher to an allowlist of known editor binaries (Antigravity, VS Code, Cursor, Windsurf, VSCodium, Sublime Text, IntelliJ IDEA, PyCharm, Zed) with `shell: false`.
2. **Step-by-Step Dry Run (`/api/dry-run`):**
   - When the local companion is running, Dry Run executes your code directly on your host machine using local `java`, `python3`, `node`, `gcc`, or `g++` (unsandboxed, with a stripped environment for C/C++). Do not run untrusted code in Dry Run.
   - When the companion is offline, Dry Run uses the in-browser tracer inside the extension panel.
3. **Cloud Fallback (`auto` / `cloud`):**
   - When **Execution Engine** is set to `Auto` (default) and the local companion is offline, or when set to `Cloud Runner Only`, clicking **Run** sends your source code and stdin over HTTPS to `godbolt.org` (Java, Python, C, C++) or `wandbox.org` (JavaScript).
   - Switch **Execution Engine** to **Local Piston Companion Only (127.0.0.1)** in Settings if you never want code to leave your machine.

## Reporting a Vulnerability

If you find a security issue, open a private security advisory on GitHub or contact the maintainer directly before disclosing it publicly. Include the affected file, line numbers, and steps to reproduce.
