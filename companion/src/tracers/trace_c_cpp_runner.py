#!/usr/bin/env python3
"""
Real C and C++ Dry-Run Tracer via lightweight source instrumentation + native gcc/g++ execution.
Compiles with -O0 (cached by SHA-256 hash), runs the real compiled native binary with stdin,
captures real stdout/stderr + live runtime values of tracked variables at every executed line,
and outputs the exact YapNCode DryRunResult JSON schema.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


SCALAR_TYPES_C = (
    "int", "long", "short", "char", "float", "double", "size_t",
    "unsigned", "signed", "long long", "unsigned int", "unsigned long"
)

DECL_RE = re.compile(
    r"^\s*(?:const\s+)?"
    r"(?:(std::string|string|bool|char\s*\*|const\s+char\s*\*|"
    r"unsigned\s+long\s+long|long\s+long|unsigned\s+long|unsigned\s+int|"
    r"size_t|double|float|long|short|int|char))\s+"
    r"([A-Za-z_]\w*)\s*(?:=|;|,)"
)

FOR_INIT_RE = re.compile(
    r"^\s*for\s*\(\s*(?:(size_t|long\s+long|unsigned\s+int|int|long|char))\s+([A-Za-z_]\w*)\s*="
)

FOR_RANGE_RE = re.compile(
    r"^\s*for\s*\(\s*(?:const\s+)?(char|int|long|double|float|auto|std::string|string)\s*&?\s*([A-Za-z_]\w*)\s*:"
)

FUNC_START_RE = re.compile(
    r"^\s*(?:static\s+|inline\s+)?(?:[\w:<>]+\s+\*?\s*)([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?\s*$"
)


def fmt_spec_for(var_type: str, is_cpp: bool) -> str | None:
    t = re.sub(r"\s+", " ", var_type.strip())
    if is_cpp:
        return "cpp"
    if t in ("int", "short", "signed"):
        return "%d"
    if t in ("unsigned", "unsigned int"):
        return "%u"
    if t in ("long",):
        return "%ld"
    if t in ("unsigned long", "size_t"):
        return "%zu"
    if t in ("long long",):
        return "%lld"
    if t in ("unsigned long long",):
        return "%llu"
    if t in ("float", "double"):
        return "%g"
    if t == "char":
        return "'%c'"
    if "char *" in t or "char*" in t:
        return '"%.48s"'
    return None


def make_trace_call(line_no: int, func_name: str, vars_in_scope: list[tuple[str, str]], is_cpp: bool) -> str:
    if is_cpp:
        parts = [f'__ca_begin({line_no}, "{func_name}");']
        for name, _vtype in vars_in_scope[-8:]:
            parts.append(f'__ca_kv("{name}", {name});')
        parts.append("__ca_end();")
        return " ".join(parts)
    else:
        parts = [f'__ca_begin({line_no}, "{func_name}");']
        for name, vtype in vars_in_scope[-8:]:
            spec = fmt_spec_for(vtype, False)
            if not spec:
                continue
            if spec == '"%.48s"':
                parts.append(f'__ca_kv_str("{name}", ({name}) ? ({name}) : "NULL");')
            elif spec == "'%c'":
                parts.append(f'__ca_kv_char("{name}", {name});')
            else:
                parts.append(f'__ca_kv_fmt("{name}", "{spec}", {name});')
        parts.append("__ca_end();")
        return " ".join(parts)


C_RUNTIME_HEADER = r"""
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>

static FILE *__ca_fp = NULL;
static int __ca_steps = 0;
static int __ca_max_steps = 400;
static int __ca_first_kv = 1;

static void __ca_init(void) {
    if (__ca_fp) return;
    const char *p = getenv("YAPNCODE_TRACE_FILE");
    const char *m = getenv("YAPNCODE_MAX_STEPS");
    if (m && atoi(m) > 0) __ca_max_steps = atoi(m);
    if (p && *p) __ca_fp = fopen(p, "w");
}

static void __ca_json_str(FILE *f, const char *s) {
    fputc('"', f);
    if (s) {
        for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
            if (*p == '"') fputs("\\\"", f);
            else if (*p == '\\') fputs("\\\\", f);
            else if (*p == '\n') fputs("\\n", f);
            else if (*p == '\r') fputs("\\r", f);
            else if (*p == '\t') fputs("\\t", f);
            else if (*p < 32) fprintf(f, "\\u%04x", *p);
            else fputc(*p, f);
        }
    }
    fputc('"', f);
}

static void __ca_begin(int line, const char *fn) {
    __ca_init();
    fflush(stdout);
    if (!__ca_fp) return;
    if (__ca_steps >= __ca_max_steps) {
        fprintf(__ca_fp, "{\"__truncated\":true}\n");
        fflush(__ca_fp);
        exit(0);
    }
    __ca_steps++;
    __ca_first_kv = 1;
    fprintf(__ca_fp, "{\"line\":%d,\"method\":", line);
    __ca_json_str(__ca_fp, fn);
    fprintf(__ca_fp, ",\"outPos\":%ld,\"vars\":{", ftell(stdout));
}

static void __ca_kv_fmt(const char *name, const char *fmt, ...) {
    if (!__ca_fp) return;
    char buf[128];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    if (!__ca_first_kv) fputc(',', __ca_fp);
    __ca_first_kv = 0;
    __ca_json_str(__ca_fp, name);
    fputc(':', __ca_fp);
    __ca_json_str(__ca_fp, buf);
}

static void __ca_kv_char(const char *name, char c) {
    char buf[16];
    if (c >= 32 && c < 127) snprintf(buf, sizeof(buf), "'%c'", c);
    else snprintf(buf, sizeof(buf), "%d", (int)c);
    __ca_kv_fmt(name, "%s", buf);
}

static void __ca_kv_str(const char *name, const char *s) {
    if (!__ca_fp) return;
    char buf[64];
    snprintf(buf, sizeof(buf), "\"%.48s\"", s ? s : "NULL");
    if (!__ca_first_kv) fputc(',', __ca_fp);
    __ca_first_kv = 0;
    __ca_json_str(__ca_fp, name);
    fputc(':', __ca_fp);
    __ca_json_str(__ca_fp, buf);
}

static void __ca_end(void) {
    if (!__ca_fp) return;
    fprintf(__ca_fp, "}}\n");
    fflush(__ca_fp);
}
"""

CPP_RUNTIME_HEADER = r"""
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>

static FILE *__ca_fp = nullptr;
static int __ca_steps = 0;
static int __ca_max_steps = 400;
static bool __ca_first_kv = true;

static void __ca_init() {
    if (__ca_fp) return;
    const char *p = std::getenv("YAPNCODE_TRACE_FILE");
    const char *m = std::getenv("YAPNCODE_MAX_STEPS");
    if (m && std::atoi(m) > 0) __ca_max_steps = std::atoi(m);
    if (p && *p) __ca_fp = std::fopen(p, "w");
}

static void __ca_json_str(FILE *f, const std::string &s) {
    std::fputc('"', f);
    for (unsigned char c : s) {
        if (c == '"') std::fputs("\\\"", f);
        else if (c == '\\') std::fputs("\\\\", f);
        else if (c == '\n') std::fputs("\\n", f);
        else if (c == '\r') std::fputs("\\r", f);
        else if (c == '\t') std::fputs("\\t", f);
        else if (c < 32) std::fprintf(f, "\\u%04x", c);
        else std::fputc(c, f);
    }
    std::fputc('"', f);
}

static void __ca_begin(int line, const char *fn) {
    __ca_init();
    std::cout.flush();
    std::fflush(stdout);
    if (!__ca_fp) return;
    if (__ca_steps >= __ca_max_steps) {
        std::fprintf(__ca_fp, "{\"__truncated\":true}\n");
        std::fflush(__ca_fp);
        std::exit(0);
    }
    __ca_steps++;
    __ca_first_kv = true;
    std::fprintf(__ca_fp, "{\"line\":%d,\"method\":", line);
    __ca_json_str(__ca_fp, fn);
    std::fprintf(__ca_fp, ",\"outPos\":%ld,\"vars\":{", std::ftell(stdout));
}

template <typename T>
static std::string __ca_fmt(const T &val) {
    std::ostringstream oss;
    oss << val;
    std::string s = oss.str();
    if (s.size() > 56) s = s.substr(0, 53) + "...";
    return s;
}

static std::string __ca_fmt(const std::string &val) {
    std::string s = val.size() > 48 ? val.substr(0, 45) + "..." : val;
    return "\"" + s + "\"";
}

static std::string __ca_fmt(char val) {
    if (val >= 32 && val < 127) return std::string("'") + val + "'";
    return std::to_string((int)val);
}

static std::string __ca_fmt(bool val) {
    return val ? "true" : "false";
}

template <typename T>
static void __ca_kv(const char *name, const T &val) {
    if (!__ca_fp) return;
    if (!__ca_first_kv) std::fputc(',', __ca_fp);
    __ca_first_kv = false;
    __ca_json_str(__ca_fp, name);
    std::fputc(':', __ca_fp);
    __ca_json_str(__ca_fp, __ca_fmt(val));
}

static void __ca_end() {
    if (!__ca_fp) return;
    std::fprintf(__ca_fp, "}}\n");
    std::fflush(__ca_fp);
}
"""


def instrument_source(source: str, is_cpp: bool) -> str:
    lines = source.replace("\r\n", "\n").split("\n")
    out: list[str] = [CPP_RUNTIME_HEADER if is_cpp else C_RUNTIME_HEADER]

    brace_depth = 0
    scope_stack: list[list[tuple[str, str]]] = [[]]
    current_func = "main"
    in_block_comment = False

    for idx, raw in enumerate(lines, start=1):
        stripped = raw.strip()

        # Track block comments crudely
        if in_block_comment:
            out.append(raw)
            if "*/" in stripped:
                in_block_comment = False
            continue
        if stripped.startswith("/*") and "*/" not in stripped:
            in_block_comment = True
            out.append(raw)
            continue

        # Preprocessor, empty, comment-only, closing brace only
        if not stripped or stripped.startswith("#") or stripped.startswith("//") or stripped.startswith("using "):
            out.append(raw)
            continue

        # Detect function entry at top level
        if brace_depth == 0:
            fm = FUNC_START_RE.match(raw)
            if fm and fm.group(1) not in ("if", "for", "while", "switch", "struct", "class", "enum"):
                current_func = fm.group(1)

        opens = stripped.count("{")
        closes = stripped.count("}")

        # Collect currently visible vars from all active scopes
        visible: list[tuple[str, str]] = []
        seen_names: set[str] = set()
        for sc in scope_stack[1:]:
            for vname, vtype in sc:
                if vname not in seen_names:
                    seen_names.add(vname)
                    visible.append((vname, vtype))

        # Check if this line is a `for (...) {` loop header
        is_for_block = stripped.startswith("for") and stripped.endswith("{")
        is_while_block = stripped.startswith("while") and stripped.endswith("{")
        is_if_block = (stripped.startswith("if") or stripped.startswith("else if")) and stripped.endswith("{")

        # Handle closing braces BEFORE updating scopes
        if closes > 0 and opens == 0:
            out.append(raw)
            for _ in range(closes):
                if brace_depth > 0:
                    brace_depth -= 1
                    if len(scope_stack) > 1:
                        scope_stack.pop()
            continue

        if brace_depth >= 1 and (is_for_block or is_while_block or is_if_block):
            out.append(raw)
            brace_depth += opens
            new_scope: list[tuple[str, str]] = []
            fm_init = FOR_INIT_RE.match(raw)
            fm_range = FOR_RANGE_RE.match(raw)
            if fm_init:
                new_scope.append((fm_init.group(2), fm_init.group(1)))
            elif fm_range:
                new_scope.append((fm_range.group(2), fm_range.group(1)))
            scope_stack.append(new_scope)
            # Emit trace immediately inside the loop/branch body with loop var included
            body_vars = visible + [v for v in new_scope if v[0] not in seen_names]
            out.append("    " + make_trace_call(idx, current_func, body_vars, is_cpp))
            continue

        # Regular statement inside a function
        out.append(raw)

        # Update brace depth & scopes
        if opens > 0:
            for _ in range(opens):
                brace_depth += 1
                scope_stack.append([])
        if closes > 0:
            for _ in range(closes):
                if brace_depth > 0:
                    brace_depth -= 1
                    if len(scope_stack) > 1:
                        scope_stack.pop()

        # If we are inside a function body and this is a complete statement ending with ';'
        if brace_depth >= 1 and stripped.endswith(";") and not stripped.startswith("return") and not stripped.startswith("break") and not stripped.startswith("continue"):
            dm = DECL_RE.match(raw)
            if dm:
                vtype, vname = dm.group(1), dm.group(2)
                if vname not in seen_names:
                    scope_stack[-1].append((vname, vtype))
                    visible.append((vname, vtype))
            out.append("    " + make_trace_call(idx, current_func, visible, is_cpp))

    return "\n".join(out) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--language", required=True, choices=["c", "cpp"])
    parser.add_argument("--source", required=True)
    parser.add_argument("--stdin-file", required=True)
    parser.add_argument("--max-steps", type=int, default=400)
    parser.add_argument("--timeout-ms", type=int, default=5000)
    args = parser.parse_args()

    is_cpp = args.language == "cpp"
    raw_source = Path(args.source).read_text(encoding="utf-8")
    source_lines = raw_source.replace("\r\n", "\n").split("\n")
    stdin_text = Path(args.stdin_file).read_text(encoding="utf-8") if os.path.exists(args.stdin_file) else ""

    instrumented = instrument_source(raw_source, is_cpp)

    # Content-hash binary cache to skip recompiling unchanged code
    cache_root = Path(tempfile.gettempdir()) / "yapncode-ccpp-tracer-cache"
    cache_root.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256((args.language + "\0" + instrumented).encode("utf-8")).hexdigest()[:24]
    ext = ".cpp" if is_cpp else ".c"
    bin_ext = ".exe" if os.name == "nt" else ""
    bin_path = cache_root / f"prog_{h}{bin_ext}"

    compiler = "g++" if is_cpp else "gcc"
    if not bin_path.exists():
        src_path = cache_root / f"prog_{h}_{os.getpid()}{ext}"
        tmp_bin_path = cache_root / f"prog_{h}_{os.getpid()}{bin_ext}"
        src_path.write_text(instrumented, encoding="utf-8")
        compile_cmd = [compiler, "-O0", "-std=c++17" if is_cpp else "-std=c11", str(src_path), "-o", str(tmp_bin_path)]
        try:
            comp = subprocess.run(compile_cmd, capture_output=True, text=True, timeout=15)
        except FileNotFoundError:
            print(json.dumps({
                "supported": True,
                "steps": [],
                "finalOutput": "",
                "stderr": f"Compiler '{compiler}' not found on PATH.",
                "exitCode": 1,
                "truncated": False
            }))
            return
        except subprocess.TimeoutExpired:
            print(json.dumps({
                "supported": True,
                "steps": [],
                "finalOutput": "",
                "stderr": "Compilation timed out.",
                "exitCode": 124,
                "truncated": False
            }))
            return
        if comp.returncode == 0 and tmp_bin_path.exists():
            try:
                os.replace(tmp_bin_path, bin_path)
            except OSError:
                bin_path = tmp_bin_path
        if comp.returncode != 0:
            # Fallback: compile uninstrumented source to report exact user compile error
            err_msg = (comp.stderr or comp.stdout or "Compilation failed").strip()
            print(json.dumps({
                "supported": True,
                "steps": [],
                "finalOutput": "",
                "stderr": err_msg,
                "exitCode": comp.returncode,
                "truncated": False
            }))
            return

    with tempfile.TemporaryDirectory(prefix="yapncode-ccpp-run-") as run_dir:
        trace_file = Path(run_dir) / "trace.jsonl"
        stdout_file = Path(run_dir) / "stdout.txt"
        env = {}
        for k in ("PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH"):
            v = os.environ.get(k)
            if v:
                env[k] = v
        env["YAPNCODE_TRACE_FILE"] = str(trace_file)
        env["YAPNCODE_MAX_STEPS"] = str(args.max_steps)

        truncated = False
        exit_code = 0
        stderr_out = ""
        try:
            with open(stdout_file, "wb") as fout:
                proc = subprocess.run(
                    [str(bin_path)],
                    input=stdin_text.encode("utf-8"),
                    stdout=fout,
                    stderr=subprocess.PIPE,
                    env=env,
                    timeout=max(0.5, args.timeout_ms / 1000.0)
                )
                exit_code = proc.returncode
                stderr_out = proc.stderr.decode("utf-8", errors="replace").strip()
        except subprocess.TimeoutExpired:
            truncated = True
            exit_code = 124
            stderr_out = f"Execution timed out after {args.timeout_ms}ms"

        final_stdout = stdout_file.read_text(encoding="utf-8", errors="replace") if stdout_file.exists() else ""
        final_stdout_bytes = stdout_file.read_bytes() if stdout_file.exists() else b""

        steps = []
        prev_vars: dict[str, str] = {}
        if trace_file.exists():
            for line in trace_file.read_text(encoding="utf-8", errors="replace").splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    ev = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if ev.get("__truncated"):
                    truncated = True
                    continue
                ln = int(ev.get("line", 1))
                out_pos = int(ev.get("outPos", 0))
                out_so_far = final_stdout_bytes[:max(0, out_pos)].decode("utf-8", errors="replace") if out_pos >= 0 else final_stdout
                cur_vars = {str(k): str(v) for k, v in (ev.get("vars") or {}).items()}
                changed = [k for k, v in cur_vars.items() if prev_vars.get(k) != v]
                prev_vars = dict(cur_vars)
                code_str = source_lines[ln - 1].strip() if 1 <= ln <= len(source_lines) else ""
                steps.append({
                    "step": len(steps) + 1,
                    "line": ln,
                    "code": code_str,
                    "method": str(ev.get("method", "main")),
                    "className": "C++" if is_cpp else "C",
                    "vars": cur_vars,
                    "changedVars": changed,
                    "outputSoFar": out_so_far
                })

        if steps and steps[-1]["outputSoFar"] != final_stdout:
            steps.append({
                "step": len(steps) + 1,
                "line": steps[-1]["line"],
                "code": "(program finished)",
                "method": steps[-1]["method"],
                "className": "C++" if is_cpp else "C",
                "vars": dict(prev_vars),
                "changedVars": [],
                "outputSoFar": final_stdout
            })

        print(json.dumps({
            "supported": True,
            "steps": steps,
            "finalOutput": final_stdout,
            "stderr": stderr_out,
            "exitCode": exit_code,
            "truncated": truncated
        }))


if __name__ == "__main__":
    main()
