#!/usr/bin/env python3
"""
trace_runner.py: real line-by-line Python execution tracer for YapNCode Dry Run.

Executes user Python code in an isolated namespace with StringIO stdin/stdout,
traces `'line'` events strictly for `<user_code>` via `sys.settrace`, enforces
step limit and wall-clock timeout, and emits the shared Dry Run JSON schema.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import time
import traceback
import types
from pathlib import Path
from typing import Any

USER_FILENAME = "<user_code>"
DEFAULT_MAX_STEPS = 400
DEFAULT_TIMEOUT_MS = 5000
MAX_CONTAINER_PREVIEW = 12


class _TraceTimeoutError(BaseException):
    """Internal sentinel exception to abort tracing when wall-clock limit hits."""


def _format_value(val: Any, seen: set[int] | None = None) -> str:
    if val is None or isinstance(val, (bool, int, float)):
        return repr(val)
    if isinstance(val, str):
        return repr(val)
    if isinstance(val, (list, tuple, dict)):
        if seen is None:
            seen = set()
        obj_id = id(val)
        if obj_id in seen:
            return "[...]" if isinstance(val, list) else "(...)" if isinstance(val, tuple) else "{...}"
        seen.add(obj_id)
        try:
            if isinstance(val, list):
                items = [_format_value(x, seen) for x in val[:MAX_CONTAINER_PREVIEW]]
                if len(val) > MAX_CONTAINER_PREVIEW:
                    items.append(f"... (+{len(val) - MAX_CONTAINER_PREVIEW})")
                return "[" + ", ".join(items) + "]"
            if isinstance(val, tuple):
                items = [_format_value(x, seen) for x in val[:MAX_CONTAINER_PREVIEW]]
                if len(val) > MAX_CONTAINER_PREVIEW:
                    items.append(f"... (+{len(val) - MAX_CONTAINER_PREVIEW})")
                suffix = "," if len(val) == 1 else ""
                return "(" + ", ".join(items) + suffix + ")"
            pairs = []
            for idx, (k, v) in enumerate(val.items()):
                if idx >= MAX_CONTAINER_PREVIEW:
                    pairs.append(f"... (+{len(val) - MAX_CONTAINER_PREVIEW})")
                    break
                pairs.append(f"{_format_value(k, seen)}: {_format_value(v, seen)}")
            return "{" + ", ".join(pairs) + "}"
        finally:
            seen.discard(obj_id)
    try:
        r = repr(val)
        return r if len(r) <= 120 else r[:117] + "..."
    except Exception:
        return f"<{type(val).__name__}>"


def _is_visible_var(name: str, val: Any) -> bool:
    if name.startswith("__") and name.endswith("__"):
        return False
    if isinstance(val, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
        return False
    return True


def run_trace(
    source_code: str,
    stdin_text: str = "",
    max_steps: int = DEFAULT_MAX_STEPS,
    timeout_ms: int = DEFAULT_TIMEOUT_MS,
) -> dict[str, Any]:
    source_lines = source_code.splitlines()
    steps: list[dict[str, Any]] = []
    prev_vars: dict[str, str] = {}
    truncated = False
    exit_code = 0

    stdin_buf = io.StringIO(stdin_text)
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()

    orig_stdin, orig_stdout, orig_stderr = sys.stdin, sys.stdout, sys.stderr
    orig_trace = sys.gettrace()

    start_mono = time.monotonic()
    deadline_mono = start_mono + (timeout_ms / 1000.0)

    def trace_fn(frame: types.FrameType, event: str, arg: Any) -> Any:
        nonlocal truncated
        if frame.f_code.co_filename != USER_FILENAME:
            return None

        if time.monotonic() >= deadline_mono:
            truncated = True
            raise _TraceTimeoutError(f"Execution timed out after {timeout_ms}ms")

        if event == "line":
            if len(steps) >= max_steps:
                truncated = True
                # Disable further tracing so remaining code finishes quickly within timeout.
                return None

            lineno = frame.f_lineno
            code_line = source_lines[lineno - 1] if 1 <= lineno <= len(source_lines) else ""
            current_vars: dict[str, str] = {}
            for k, v in frame.f_locals.items():
                if _is_visible_var(k, v):
                    current_vars[k] = _format_value(v)

            changed_vars = [
                k for k, v in current_vars.items()
                if k not in prev_vars or prev_vars[k] != v
            ]
            prev_vars.clear()
            prev_vars.update(current_vars)

            steps.append({
                "step": len(steps) + 1,
                "line": lineno,
                "code": code_line,
                "method": frame.f_code.co_name,
                "className": USER_FILENAME,
                "vars": current_vars,
                "changedVars": changed_vars,
                "outputSoFar": stdout_buf.getvalue(),
            })
        return trace_fn

    namespace: dict[str, Any] = {
        "__name__": "__main__",
        "__file__": USER_FILENAME,
    }

    try:
        compiled = compile(source_code, USER_FILENAME, "exec")
    except SyntaxError:
        return {
            "supported": True,
            "steps": [],
            "finalOutput": "",
            "stderr": traceback.format_exc(),
            "exitCode": 1,
            "truncated": False,
        }

    try:
        sys.stdin = stdin_buf
        sys.stdout = stdout_buf
        sys.stderr = stderr_buf
        sys.settrace(trace_fn)
        exec(compiled, namespace, namespace)
    except _TraceTimeoutError as e:
        exit_code = 124
        stderr_buf.write(str(e) + "\n")
    except SystemExit as e:
        code = e.code
        exit_code = int(code) if isinstance(code, int) else (0 if code is None else 1)
    except Exception:
        exit_code = 1
        stderr_buf.write(traceback.format_exc())
    finally:
        sys.settrace(orig_trace)
        sys.stdin = orig_stdin
        sys.stdout = orig_stdout
        sys.stderr = orig_stderr

    return {
        "supported": True,
        "steps": steps,
        "finalOutput": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "exitCode": exit_code,
        "truncated": truncated,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="YapNCode Python execution tracer")
    parser.add_argument("--source", required=True, help="Path to user Python source file")
    parser.add_argument("--stdin", default="", help="Inline stdin text")
    parser.add_argument("--stdin-file", default=None, help="Path to file containing stdin")
    parser.add_argument("--max-steps", type=int, default=DEFAULT_MAX_STEPS)
    parser.add_argument("--timeout-ms", type=int, default=DEFAULT_TIMEOUT_MS)
    args = parser.parse_args()

    source_code = Path(args.source).read_text(encoding="utf-8")
    stdin_text = Path(args.stdin_file).read_text(encoding="utf-8") if args.stdin_file else args.stdin

    result = run_trace(
        source_code=source_code,
        stdin_text=stdin_text,
        max_steps=args.max_steps,
        timeout_ms=args.timeout_ms,
    )
    sys.stdout.write(json.dumps(result) + "\n")


if __name__ == "__main__":
    main()
