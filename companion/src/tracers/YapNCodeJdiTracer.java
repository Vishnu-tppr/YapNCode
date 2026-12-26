import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.ArrayReference;
import com.sun.jdi.BooleanValue;
import com.sun.jdi.ByteValue;
import com.sun.jdi.CharValue;
import com.sun.jdi.DoubleValue;
import com.sun.jdi.FloatValue;
import com.sun.jdi.IntegerValue;
import com.sun.jdi.IncompatibleThreadStateException;
import com.sun.jdi.LocalVariable;
import com.sun.jdi.Location;
import com.sun.jdi.LongValue;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.ShortValue;
import com.sun.jdi.StackFrame;
import com.sun.jdi.StringReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.Value;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.VirtualMachineManager;
import com.sun.jdi.Bootstrap;
import com.sun.jdi.connect.Connector;
import com.sun.jdi.connect.LaunchingConnector;
import com.sun.jdi.event.ClassPrepareEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.EventQueue;
import com.sun.jdi.event.EventSet;
import com.sun.jdi.event.MethodEntryEvent;
import com.sun.jdi.event.StepEvent;
import com.sun.jdi.event.VMDeathEvent;
import com.sun.jdi.event.VMDisconnectEvent;
import com.sun.jdi.request.ClassPrepareRequest;
import com.sun.jdi.request.EventRequest;
import com.sun.jdi.request.EventRequestManager;
import com.sun.jdi.request.MethodEntryRequest;
import com.sun.jdi.request.StepRequest;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import javax.tools.JavaCompiler;
import javax.tools.ToolProvider;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * YapNCodeJdiTracer: real line-by-line Java execution tracer powered by JDI.
 *
 * Compiles user Java source with `javac -g`, launches it via the default JDI
 * LaunchingConnector, pipes stdin, continuously drains stdout/stderr on daemon
 * threads so `outputSoFar` is captured at every step, and emits JSON to stdout.
 */
public class YapNCodeJdiTracer {

    private static final int DEFAULT_MAX_STEPS = 400;
    private static final long DEFAULT_TIMEOUT_MS = 5000L;
    private static final int MAX_ARRAY_PREVIEW = 12;
    private static final String[] EXCLUDED_PREFIXES = {
        "java.*", "javax.*", "sun.*", "com.sun.*", "jdk.*"
    };

    private static final class TraceStep {
        final int stepIndex;
        final int line;
        final String code;
        final String method;
        final String className;
        final Map<String, String> vars;
        final List<String> changedVars;
        final String outputSoFar;

        TraceStep(
            int stepIndex,
            int line,
            String code,
            String method,
            String className,
            Map<String, String> vars,
            List<String> changedVars,
            String outputSoFar
        ) {
            this.stepIndex = stepIndex;
            this.line = line;
            this.code = code;
            this.method = method;
            this.className = className;
            this.vars = vars;
            this.changedVars = changedVars;
            this.outputSoFar = outputSoFar;
        }
    }

    private static final class StreamCollector {
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();

        synchronized void append(byte[] chunk, int length) {
            buffer.write(chunk, 0, length);
        }

        synchronized String snapshot() {
            return buffer.toString(StandardCharsets.UTF_8);
        }
    }

    private static final class Config {
        Path sourcePath;
        String mainClass;
        String stdin = "";
        int maxSteps = DEFAULT_MAX_STEPS;
        long timeoutMs = DEFAULT_TIMEOUT_MS;
        String stepMode = "into"; // "into" (user classes only) or "over"
    }

    public static void main(String[] args) {
        Config cfg;
        try {
            cfg = parseArgs(args);
        } catch (IllegalArgumentException e) {
            System.out.println(buildErrorJson(e.getMessage(), 2));
            return;
        }

        String sourceText;
        try {
            sourceText = Files.readString(cfg.sourcePath, StandardCharsets.UTF_8);
        } catch (IOException e) {
            System.out.println(buildErrorJson("Failed to read source file: " + e.getMessage(), 2));
            return;
        }
        String[] sourceLines = sourceText.split("\\R", -1);

        Path cacheRoot = Paths.get(System.getProperty("java.io.tmpdir"), "yapncode-jdi-user-classes");
        String cacheKey = sha256Hex(sourceText + "\0" + cfg.mainClass + "\0" + Runtime.version());
        Path classDir = cacheRoot.resolve(cacheKey);
        Path readyMarker = classDir.resolve(".ready");

        try {
            if (!Files.exists(readyMarker)) {
                Files.createDirectories(cacheRoot);
                Path stageDir = Files.createTempDirectory(cacheRoot, "stage-");
                try {
                    String compileErr = compileJavaSource(cfg, stageDir);
                    if (compileErr != null) {
                        System.out.println(buildResultJson(true, List.of(), "", compileErr, 1, false));
                        return;
                    }
                    Files.writeString(stageDir.resolve(".ready"), "ok", StandardCharsets.UTF_8);
                    try {
                        Files.move(stageDir, classDir, StandardCopyOption.ATOMIC_MOVE);
                    } catch (IOException moveEx) {
                        if (!Files.exists(readyMarker)) {
                            Files.move(stageDir, classDir, StandardCopyOption.REPLACE_EXISTING);
                        } else {
                            deleteRecursively(stageDir);
                        }
                    }
                } finally {
                    if (Files.exists(stageDir)) deleteRecursively(stageDir);
                }
            }

            // 2. Launch target via JDI LaunchingConnector
            TraceResult result = runWithJdi(cfg, classDir, sourceLines);
            System.out.println(buildResultJson(
                true,
                result.steps,
                result.finalOutput,
                result.stderr,
                result.exitCode,
                result.truncated
            ));
        } catch (Exception e) {
            System.out.println(buildErrorJson(
                e.getClass().getSimpleName() + ": " + (e.getMessage() == null ? "" : e.getMessage()), 1
            ));
        }
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }

    private static String compileJavaSource(Config cfg, Path outDir) throws Exception {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler != null) {
            ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
            ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
            int exit = compiler.run(
                null,
                outBuf,
                errBuf,
                "-g:lines,vars",
                "-proc:none",
                "-d",
                outDir.toString(),
                cfg.sourcePath.toAbsolutePath().toString()
            );
            if (exit == 0) return null;
            String err = errBuf.toString(StandardCharsets.UTF_8);
            String out = outBuf.toString(StandardCharsets.UTF_8);
            return (err + (out.isEmpty() ? "" : "\n" + out)).trim();
        }
        // Fallback to external javac with drained streams
        ProcessBuilder compilePb = new ProcessBuilder(
            "javac", "-g:lines,vars", "-proc:none", "-d", outDir.toString(), cfg.sourcePath.toAbsolutePath().toString()
        );
        Process compileProc = compilePb.start();
        StreamCollector cOut = new StreamCollector();
        StreamCollector cErr = new StreamCollector();
        Thread tOut = startDrainThread(compileProc.getInputStream(), cOut, "javac-out");
        Thread tErr = startDrainThread(compileProc.getErrorStream(), cErr, "javac-err");
        boolean ok = compileProc.waitFor(cfg.timeoutMs, TimeUnit.MILLISECONDS);
        if (!ok) {
            compileProc.destroyForcibly();
            return "Compilation timed out";
        }
        tOut.join(1000);
        tErr.join(1000);
        if (compileProc.exitValue() == 0) return null;
        return (cErr.snapshot() + "\n" + cOut.snapshot()).trim();
    }

    private static final class TraceResult {
        List<TraceStep> steps = new ArrayList<>();
        String finalOutput = "";
        String stderr = "";
        int exitCode = 0;
        boolean truncated = false;
    }

    private static TraceResult runWithJdi(Config cfg, Path classDir, String[] sourceLines) throws Exception {
        TraceResult result = new TraceResult();
        VirtualMachineManager vmm = Bootstrap.virtualMachineManager();
        LaunchingConnector connector = vmm.defaultConnector();

        Map<String, Connector.Argument> connArgs = connector.defaultArguments();
        connArgs.get("main").setValue(cfg.mainClass);
        connArgs.get("options").setValue("-XX:TieredStopAtLevel=1 -Xmx64m -cp \"" + classDir.toAbsolutePath() + "\"");

        VirtualMachine vm = connector.launch(connArgs);
        Process proc = vm.process();

        StreamCollector stdoutCollector = new StreamCollector();
        StreamCollector stderrCollector = new StreamCollector();

        Thread stdoutThread = startDrainThread(proc.getInputStream(), stdoutCollector, "jdi-stdout");
        Thread stderrThread = startDrainThread(proc.getErrorStream(), stderrCollector, "jdi-stderr");
        Thread stdinThread = startStdinWriterThread(proc.getOutputStream(), cfg.stdin);

        EventRequestManager erm = vm.eventRequestManager();
        ClassPrepareRequest cpr = erm.createClassPrepareRequest();
        cpr.addClassFilter(cfg.mainClass);
        cpr.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        cpr.enable();

        MethodEntryRequest mer = null;
        StepRequest stepReq = null;

        long startMs = System.currentTimeMillis();
        long deadlineMs = startMs + cfg.timeoutMs;
        boolean tracingStarted = false;
        boolean stepLimitHit = false;
        boolean disconnected = false;
        Map<String, String> prevVars = new LinkedHashMap<>();

        EventQueue queue = vm.eventQueue();
        while (!disconnected) {
            long remainingMs = deadlineMs - System.currentTimeMillis();
            if (remainingMs <= 0) {
                result.truncated = true;
                String msg = "Execution timed out after " + cfg.timeoutMs + "ms";
                result.stderr = appendStderrNote(stderrCollector.snapshot(), msg);
                try {
                    vm.exit(124);
                } catch (Exception ignored) {
                }
                proc.destroyForcibly();
                result.exitCode = 124;
                break;
            }

            EventSet eventSet = queue.remove(Math.min(remainingMs, 100L));
            if (eventSet == null) {
                continue;
            }

            try {
                for (Event event : eventSet) {
                    if (event instanceof ClassPrepareEvent cpe) {
                        ReferenceType refType = cpe.referenceType();
                        if (refType.name().equals(cfg.mainClass) && !tracingStarted) {
                            mer = erm.createMethodEntryRequest();
                            mer.addClassFilter(refType);
                            mer.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
                            mer.enable();
                            cpr.disable();
                        }
                    } else if (event instanceof MethodEntryEvent mee) {
                        if (!tracingStarted && mee.method().name().equals("main") && mee.method().isStatic() && "([Ljava/lang/String;)V".equals(mee.method().signature())) {
                            tracingStarted = true;
                            if (mer != null) {
                                mer.disable();
                            }

                            ThreadReference thread = mee.thread();
                            if (result.steps.size() < cfg.maxSteps) {
                                recordStep(
                                    result, thread, mee.location(), sourceLines,
                                    prevVars, stdoutCollector
                                );
                            }

                            int depth = "over".equals(cfg.stepMode)
                                ? StepRequest.STEP_OVER
                                : StepRequest.STEP_INTO;
                            stepReq = erm.createStepRequest(thread, StepRequest.STEP_LINE, depth);
                            for (String excluded : EXCLUDED_PREFIXES) {
                                stepReq.addClassExclusionFilter(excluded);
                            }
                            stepReq.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
                            stepReq.enable();
                        }
                    } else if (event instanceof StepEvent se) {
                        Location loc = se.location();
                        if (isUserClass(loc.declaringType().name())) {
                            if (result.steps.size() >= cfg.maxSteps) {
                                result.truncated = true;
                                stepLimitHit = true;
                                if (stepReq != null) {
                                    stepReq.disable();
                                }
                            } else {
                                recordStep(
                                    result, se.thread(), loc, sourceLines,
                                    prevVars, stdoutCollector
                                );
                            }
                        }
                    } else if (event instanceof VMDeathEvent || event instanceof VMDisconnectEvent) {
                        disconnected = true;
                    }
                }
            } finally {
                if (!disconnected) {
                    try {
                        eventSet.resume();
                    } catch (Exception ignored) {
                        disconnected = true;
                    }
                }
            }
        }

        // Wait briefly for debuggee termination and daemon readers to flush final bytes
        long waitLeft = Math.max(200L, deadlineMs - System.currentTimeMillis());
        if (!proc.waitFor(waitLeft, TimeUnit.MILLISECONDS)) {
            proc.destroyForcibly();
            if (result.exitCode == 0) {
                result.exitCode = 124;
                result.truncated = true;
            }
        } else if (result.exitCode == 0) {
            result.exitCode = proc.exitValue();
        }

        joinQuietly(stdinThread, 200L);
        joinQuietly(stdoutThread, 1000L);
        joinQuietly(stderrThread, 1000L);

        result.finalOutput = stdoutCollector.snapshot();
        if (result.stderr.isEmpty()) {
            result.stderr = stderrCollector.snapshot();
        }
        if (stepLimitHit && result.stderr.isEmpty()) {
            // Keep stderr clean on step limit truncation; JSON flag `truncated: true` signals it.
        }
        return result;
    }

    private static void recordStep(
        TraceResult result,
        ThreadReference thread,
        Location loc,
        String[] sourceLines,
        Map<String, String> prevVars,
        StreamCollector stdoutCollector
    ) {
        int line = loc.lineNumber();
        if (line <= 0) {
            return;
        }
        String code = (line <= sourceLines.length) ? sourceLines[line - 1] : "";
        String method = loc.method().name();
        String className = loc.declaringType().name();

        Map<String, String> currentVars = new LinkedHashMap<>();
        try {
            if (thread.frameCount() > 0) {
                StackFrame frame = thread.frame(0);
                List<LocalVariable> visible = frame.visibleVariables();
                Map<LocalVariable, Value> values = frame.getValues(visible);
                for (LocalVariable lv : visible) {
                    String name = lv.name();
                    if (name == null || name.startsWith("$")) {
                        continue;
                    }
                    Value val = values.get(lv);
                    currentVars.put(name, formatValue(val));
                }
            }
        } catch (AbsentInformationException | IncompatibleThreadStateException ignored) {
            // No debug info for this frame or thread not suspended cleanly
        }

        List<String> changedVars = new ArrayList<>();
        for (Map.Entry<String, String> entry : currentVars.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (!prevVars.containsKey(key) || !val.equals(prevVars.get(key))) {
                changedVars.add(key);
            }
        }

        prevVars.clear();
        prevVars.putAll(currentVars);

        result.steps.add(new TraceStep(
            result.steps.size() + 1,
            line,
            code,
            method,
            className,
            currentVars,
            changedVars,
            stdoutCollector.snapshot()
        ));
    }

    private static boolean isUserClass(String className) {
        return !(className.startsWith("java.")
            || className.startsWith("javax.")
            || className.startsWith("sun.")
            || className.startsWith("com.sun.")
            || className.startsWith("jdk."));
    }

    private static String formatValue(Value val) {
        if (val == null) {
            return "null";
        }
        if (val instanceof StringReference sr) {
            return "\"" + escapeDisplayString(sr.value()) + "\"";
        }
        if (val instanceof CharValue cv) {
            return "'" + escapeDisplayChar(cv.value()) + "'";
        }
        if (val instanceof BooleanValue bv) {
            return Boolean.toString(bv.value());
        }
        if (val instanceof ByteValue
            || val instanceof ShortValue
            || val instanceof IntegerValue
            || val instanceof LongValue
            || val instanceof FloatValue
            || val instanceof DoubleValue) {
            return val.toString();
        }
        if (val instanceof ArrayReference ar) {
            int len = ar.length();
            int limit = Math.min(len, MAX_ARRAY_PREVIEW);
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < limit; i++) {
                if (i > 0) sb.append(", ");
                sb.append(formatValue(ar.getValue(i)));
            }
            if (len > limit) {
                sb.append(", ... (+").append(len - limit).append(")");
            }
            sb.append("]");
            return sb.toString();
        }
        if (val instanceof ObjectReference or) {
            String full = or.referenceType().name();
            int dot = full.lastIndexOf('.');
            return (dot >= 0 ? full.substring(dot + 1) : full) + "@" + Long.toHexString(or.uniqueID());
        }
        return val.toString();
    }

    private static String escapeDisplayString(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\' -> sb.append("\\\\");
                case '"' -> sb.append("\\\"");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> sb.append(c);
            }
        }
        return sb.toString();
    }

    private static String escapeDisplayChar(char c) {
        return switch (c) {
            case '\\' -> "\\\\";
            case '\'' -> "\\'";
            case '\n' -> "\\n";
            case '\r' -> "\\r";
            case '\t' -> "\\t";
            default -> Character.toString(c);
        };
    }

    private static Thread startDrainThread(InputStream in, StreamCollector collector, String name) {
        Thread t = new Thread(() -> {
            byte[] buf = new byte[256];
            try {
                int n;
                while ((n = in.read(buf)) != -1) {
                    collector.append(buf, n);
                }
            } catch (IOException ignored) {
                // Stream closed on process termination
            }
        }, name);
        t.setDaemon(true);
        t.start();
        return t;
    }

    private static Thread startStdinWriterThread(OutputStream out, String stdin) {
        Thread t = new Thread(() -> {
            try {
                if (stdin != null && !stdin.isEmpty()) {
                    out.write(stdin.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
            } catch (IOException ignored) {
                // Process may have closed stdin early
            } finally {
                try {
                    out.close();
                } catch (IOException ignored) {
                }
            }
        }, "jdi-stdin");
        t.setDaemon(true);
        t.start();
        return t;
    }

    private static void joinQuietly(Thread t, long timeoutMs) {
        try {
            t.join(timeoutMs);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    private static String readAllUtf8(InputStream in) throws IOException {
        return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }

    private static String appendStderrNote(String existing, String note) {
        if (existing == null || existing.isEmpty()) return note;
        return existing + (existing.endsWith("\n") ? "" : "\n") + note;
    }

    private static Config parseArgs(String[] args) throws IllegalArgumentException {
        Config cfg = new Config();
        for (int i = 0; i < args.length; i++) {
            switch (args[i]) {
                case "--source" -> cfg.sourcePath = Path.of(requireNext(args, ++i, "--source"));
                case "--class" -> cfg.mainClass = requireNext(args, ++i, "--class");
                case "--stdin" -> cfg.stdin = requireNext(args, ++i, "--stdin");
                case "--stdin-file" -> {
                    Path p = Path.of(requireNext(args, ++i, "--stdin-file"));
                    try {
                        cfg.stdin = Files.readString(p, StandardCharsets.UTF_8);
                    } catch (IOException e) {
                        throw new IllegalArgumentException("Cannot read --stdin-file: " + e.getMessage());
                    }
                }
                case "--max-steps" -> cfg.maxSteps = Integer.parseInt(requireNext(args, ++i, "--max-steps"));
                case "--timeout-ms" -> cfg.timeoutMs = Long.parseLong(requireNext(args, ++i, "--timeout-ms"));
                case "--step-mode" -> cfg.stepMode = requireNext(args, ++i, "--step-mode");
                default -> throw new IllegalArgumentException("Unknown argument: " + args[i]);
            }
        }
        if (cfg.sourcePath == null) {
            throw new IllegalArgumentException("Missing required --source <file.java>");
        }
        if (cfg.mainClass == null || cfg.mainClass.isEmpty()) {
            String fn = cfg.sourcePath.getFileName().toString();
            if (fn.endsWith(".java")) {
                cfg.mainClass = fn.substring(0, fn.length() - 5);
            } else {
                throw new IllegalArgumentException("Missing required --class <MainClass>");
            }
        }
        return cfg;
    }

    private static String requireNext(String[] args, int idx, String flag) {
        if (idx >= args.length) {
            throw new IllegalArgumentException("Missing value for " + flag);
        }
        return args[idx];
    }

    private static void deleteRecursively(Path dir) {
        try {
            if (!Files.exists(dir)) return;
            try (var stream = Files.walk(dir)) {
                stream.sorted((a, b) -> b.compareTo(a)).forEach(p -> {
                    try {
                        Files.deleteIfExists(p);
                    } catch (IOException ignored) {
                    }
                });
            }
        } catch (IOException ignored) {
        }
    }

    // --- Minimal zero-dependency JSON serializer ---

    private static String buildErrorJson(String message, int exitCode) {
        return buildResultJson(true, List.of(), "", message, exitCode, false);
    }

    private static String buildResultJson(
        boolean supported,
        List<TraceStep> steps,
        String finalOutput,
        String stderr,
        int exitCode,
        boolean truncated
    ) {
        StringBuilder sb = new StringBuilder(1024);
        sb.append('{');
        sb.append("\"supported\":").append(supported).append(',');
        sb.append("\"steps\":[");
        for (int i = 0; i < steps.size(); i++) {
            if (i > 0) sb.append(',');
            TraceStep s = steps.get(i);
            sb.append('{');
            sb.append("\"step\":").append(s.stepIndex).append(',');
            sb.append("\"line\":").append(s.line).append(',');
            sb.append("\"code\":").append(jsonStr(s.code)).append(',');
            sb.append("\"method\":").append(jsonStr(s.method)).append(',');
            sb.append("\"className\":").append(jsonStr(s.className)).append(',');
            sb.append("\"vars\":{");
            int vi = 0;
            for (Map.Entry<String, String> e : s.vars.entrySet()) {
                if (vi++ > 0) sb.append(',');
                sb.append(jsonStr(e.getKey())).append(':').append(jsonStr(e.getValue()));
            }
            sb.append("},");
            sb.append("\"changedVars\":[");
            for (int ci = 0; ci < s.changedVars.size(); ci++) {
                if (ci > 0) sb.append(',');
                sb.append(jsonStr(s.changedVars.get(ci)));
            }
            sb.append("],");
            sb.append("\"outputSoFar\":").append(jsonStr(s.outputSoFar));
            sb.append('}');
        }
        sb.append("],");
        sb.append("\"finalOutput\":").append(jsonStr(finalOutput)).append(',');
        sb.append("\"stderr\":").append(jsonStr(stderr)).append(',');
        sb.append("\"exitCode\":").append(exitCode).append(',');
        sb.append("\"truncated\":").append(truncated);
        sb.append('}');
        return sb.toString();
    }

    private static String jsonStr(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder(s.length() + 2);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
        return sb.toString();
    }
}
