import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageId, RunResult, WorkspaceFile } from '../shared/types';
import type { ComplexityEstimate } from './complexityAnalyzer';
import { isDryRunSupported, runLocalBrowserDryRun, type DryRunTrace } from './dryRunEngine';
import {
  IconClose,
  IconDryRunFlow,
  IconDryRunLayout,
  IconFirst,
  IconLast,
  MorphPlayPauseIcon,
  IconStepBack,
  IconStepNext
} from './HandDrawnIcons';
import { soundEngine } from './soundEngine';
import { interleaveStdoutWithStdin, isStdinEofError, type StdinHint } from './stdinDetector';

export type ConsoleTab = 'output' | 'input' | 'dryrun';

interface ConsolePaneProps {
  languageId: LanguageId;
  activeTab: ConsoleTab;
  onTabChange: (tab: ConsoleTab) => void;
  stdin: string;
  onStdinChange: (next: string) => void;
  stdinHint: StdinHint;
  stdinPromptOpen: boolean;
  onRunWithStdin: (nextStdin: string) => void;
  onRunEmptyAnyway: () => void;
  onDismissStdinPrompt: () => void;
  onEditInputAndRerun: () => void;
  runResult: RunResult | null;
  running: boolean;
  errorBanner: string | null;
  files: WorkspaceFile[];
  activeFileName: string;
  activeCode: string;
  previewTrigger: number;
  complexity: ComplexityEstimate;
  onFetchDryRunTrace: (signal: AbortSignal) => Promise<DryRunTrace>;
  onActiveDryRunStepChange?: (step: { line: number; kind: string; action?: string; step: number } | null) => void;
  consoleDock?: 'bottom' | 'right';
  onStartDockDrag?: (e: React.PointerEvent<HTMLDivElement>) => void;
  consoleHeightPct?: number;
  isConsoleExpanded?: boolean;
  onToggleExpandConsole?: () => void;
}

export const ConsolePane: React.FC<ConsolePaneProps> = ({
  languageId,
  activeTab,
  onTabChange,
  stdin,
  onStdinChange,
  stdinHint,
  stdinPromptOpen,
  onRunWithStdin,
  onRunEmptyAnyway: _onRunEmptyAnyway,
  onDismissStdinPrompt,
  onEditInputAndRerun,
  runResult,
  running,
  errorBanner,
  files,
  activeFileName,
  activeCode,
  previewTrigger,
  complexity,
  onFetchDryRunTrace,
  onActiveDryRunStepChange,
  consoleDock = 'bottom',
  onStartDockDrag,
  consoleHeightPct,
  isConsoleExpanded,
  onToggleExpandConsole
}) => {
  const previewRef = useRef<HTMLIFrameElement | null>(null);
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const termInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const fetchDryRunRef = useRef(onFetchDryRunTrace);
  fetchDryRunRef.current = onFetchDryRunTrace;

  const [showComplexityDetail, setShowComplexityDetail] = useState(false);
  const [dryRunLayout, setDryRunLayout] = useState<'vertical' | 'horizontal'>(() => {
    try {
      const saved = localStorage.getItem('yapncode:dryRunLayout');
      if (saved === 'horizontal' || saved === 'vertical') return saved;
    } catch {
      // ignore
    }
    return 'vertical';
  });
  const toggleDryRunLayout = useCallback(() => {
    soundEngine.playTick();
    setDryRunLayout((prev) => {
      const next = prev === 'vertical' ? 'horizontal' : 'vertical';
      try {
        localStorage.setItem('yapncode:dryRunLayout', next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [dryStepIdx, setDryStepIdx] = useState(0);
  const [dryPlaying, setDryPlaying] = useState(false);

  // Continuous speed slider 0..100 (0 = 0.25x Slow, 50 = 1.0x Normal, 100 = 4.0x Fast)
  const [drySpeedSlider, setDrySpeedSlider] = useState<number>(50);
  const drySpeedFactor = Number(Math.pow(2, (drySpeedSlider - 50) / 25).toFixed(2));
  const prevDryStepRef = useRef<number>(-1);
  const [dryStdinDraft, setDryStdinDraft] = useState(stdin);
  useEffect(() => {
    setDryStdinDraft(stdin);
  }, [stdin]);
  const isWeb = languageId === 'web';

  // Auto-focus & select ONLY ONCE when Run opens the Input prompt (never on subsequent keystrokes!)
  useEffect(() => {
    if (!stdinPromptOpen) return;
    const timer = window.setTimeout(() => {
      const firstTerm = termInputRefs.current[0];
      if (firstTerm) {
        firstTerm.focus();
        firstTerm.select();
      } else if (promptInputRef.current) {
        promptInputRef.current.focus();
        promptInputRef.current.select();
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [stdinPromptOpen]);

  const [dryTrace, setDryTrace] = useState<DryRunTrace | null>(null);
  const [dryLoading, setDryLoading] = useState(false);
  const [dryError, setDryError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'dryrun') return;
    setDryStepIdx(0);
    setDryPlaying(false);

    if (!isDryRunSupported(languageId)) {
      setDryLoading(false);
      setDryError(null);
      setDryTrace({
        supported: false,
        steps: [],
        finalOutput: '',
        stderr: '',
        exitCode: 0,
        truncated: false,
        note: 'Dry Run not supported yet'
      });
      return;
    }

    const controller = new AbortController();
    // 0ms Instant Dry Run: compute MV3-safe browser trace synchronously so Dry Run starts immediately
    const instantTrace = runLocalBrowserDryRun(languageId, activeCode, stdin);
    const hasInstant = instantTrace.supported && instantTrace.steps.length > 0;
    setDryTrace(hasInstant ? instantTrace : null);
    setDryLoading(!hasInstant);
    setDryError(null);

    // Optionally upgrade in the background with native companion tracer if online
    void fetchDryRunRef.current(controller.signal)
      .then((trace) => {
        if (controller.signal.aborted) return;
        if (trace.supported && (trace.steps.length > 0 || !hasInstant)) {
          setDryTrace(trace);
        }
        setDryLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (!hasInstant) {
          const msg = err instanceof Error ? err.message : 'Dry Run failed';
          setDryTrace(null);
          setDryError(msg);
        }
        setDryLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeTab, activeFileName, activeCode, languageId, stdin]);

  // Auto-step playback for Dry Run with smooth Slow -> Fast speed slider (0.25x..4.0x)
  useEffect(() => {
    if (!dryPlaying || !dryTrace) return;
    const lastIdx = Math.max(0, dryTrace.steps.length - 1);
    const intervalMs = Math.max(120, Math.round(560 / drySpeedFactor));
    const id = window.setInterval(() => {
      setDryStepIdx((prev) => (prev >= lastIdx ? lastIdx : prev + 1));
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [dryPlaying, dryTrace, drySpeedFactor]);

  useEffect(() => {
    if (dryPlaying && dryTrace && dryStepIdx >= dryTrace.steps.length - 1) {
      setDryPlaying(false);
    }
  }, [dryPlaying, dryTrace, dryStepIdx]);

  // Contextual Dry Run audio cues on step transitions
  useEffect(() => {
    if (activeTab !== 'dryrun' || !dryTrace || dryTrace.steps.length === 0) {
      prevDryStepRef.current = -1;
      return;
    }
    if (prevDryStepRef.current === dryStepIdx) return;
    const prevIdx = prevDryStepRef.current;
    prevDryStepRef.current = dryStepIdx;
    if (prevIdx < 0) return; // silent on initial mount

    const step = dryTrace.steps[Math.min(dryStepIdx, dryTrace.steps.length - 1)];
    const prevStepObj = dryStepIdx > 0 ? dryTrace.steps[dryStepIdx - 1] : null;
    if (!step) return;

    if (dryStepIdx === dryTrace.steps.length - 1 && dryTrace.steps.length > 1) {
      soundEngine.playDryRunComplete();
    } else if (prevStepObj && step.outputSoFar.length > prevStepObj.outputSoFar.length) {
      soundEngine.playDryRunOutput();
    } else if (step.kind === 'branch' || step.kind === 'loop') {
      const taken = !/false|skip|exit|end/i.test(step.action || '');
      soundEngine.playDryRunBranch(taken);
    } else {
      soundEngine.playDryRunStep(dryStepIdx, dryTrace.steps.length);
    }
  }, [activeTab, dryTrace, dryStepIdx]);

  useEffect(() => {
    if (!isWeb || !previewRef.current?.contentWindow) return;
    const html = files.find((f) => f.name.endsWith('.html'))?.content ?? '';
    const css = files.find((f) => f.name.endsWith('.css'))?.content ?? '';
    const js = files.find((f) => f.name.endsWith('.js'))?.content ?? '';
    previewRef.current.contentWindow.postMessage({ type: 'RENDER_PREVIEW', html, css, js }, '*');
  }, [isWeb, files, previewTrigger]);

  const badgeClass = runResult
    ? runResult.timedOut
      ? 'timeout'
      : runResult.exitCode === 0
        ? 'ok'
        : 'err'
    : '';

  const previewUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('preview.html')
      : './preview.html';

  const thumbPos = activeTab === 'output' ? 0 : activeTab === 'input' ? 1 : 2;
  const currentStep = dryTrace ? dryTrace.steps[Math.min(dryStepIdx, dryTrace.steps.length - 1)] : null;

  useEffect(() => {
    if (!onActiveDryRunStepChange) return;
    if (activeTab === 'dryrun' && dryTrace && currentStep) {
      onActiveDryRunStepChange({
        line: currentStep.line,
        kind: currentStep.kind,
        action: currentStep.action,
        step: currentStep.step
      });
    } else {
      onActiveDryRunStepChange(null);
    }
  }, [activeTab, dryTrace, currentStep, onActiveDryRunStepChange]);
  const hasStdin = stdin.trim().length > 0;
  const showStdinNeededDot = !isWeb && stdinHint.needsInput && !hasStdin;
  const eofCrash = !isWeb && isStdinEofError(runResult?.stderr);

  return (
    <section
      className={`ca-console-wrap ca-console-wrap--${consoleDock}`}
      aria-label="Console and preview"
      style={consoleHeightPct ? { flex: `0 0 ${consoleHeightPct}%` } : undefined}
    >
      <div
        className="ca-console-bar"
        onPointerDown={onStartDockDrag}
        title="Drag this bar to the right or bottom to dock the Console"
      >
        <div className="ca-segmented ca-segmented-3" role="tablist" aria-label="Console tabs">
          <span
            className="ca-seg-thumb ca-seg-thumb-3"
            style={{ transform: `translateX(${thumbPos * 100}%)` }}
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'output'}
            className={`ca-seg-btn ${activeTab === 'output' ? 'active' : ''}`}
            onClick={() => onTabChange('output')}
          >
            {isWeb ? 'Preview' : 'Output'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'input'}
            className={`ca-seg-btn ${activeTab === 'input' ? 'active' : ''}`}
            onClick={() => onTabChange('input')}
            title={
              hasStdin
                ? 'Test input ready for Run and Dry Run'
                : showStdinNeededDot
                  ? `Your code reads ${stdinHint.readerLabel} — add test input here`
                  : 'Standard input (stdin)'
            }
          >
            <span>Input</span>
            {hasStdin ? (
              <span className="ca-stdin-dot ready" aria-hidden="true" />
            ) : showStdinNeededDot ? (
              <span className="ca-stdin-dot needed" aria-hidden="true" />
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dryrun'}
            className={`ca-seg-btn ${activeTab === 'dryrun' ? 'active' : ''}`}
            onClick={() => onTabChange('dryrun')}
            title="Step-by-step code flow dry run" data-kl="violet"
          >
            <IconDryRunFlow size={12} />
            <span>Dry Run</span>
          </button>
        </div>

        <div className="ca-console-meta">
          {!isWeb && (
            <button
              type="button"
              className="ca-complexity-pill"
              onClick={() => setShowComplexityDetail((v) => !v)}
              title={`Estimated complexity: ${complexity.reason} (click for details)`}
            >
              <span>T {complexity.time}</span>
              <span style={{ opacity: 0.45 }}>·</span>
              <span>S {complexity.space}</span>
            </button>
          )}
          {running && <span className="ca-running-label">Running…</span>}
          {activeTab === 'dryrun' && (
            <button
              type="button"
              className="ca-dryrun-layout-btn"
              onClick={toggleDryRunLayout}
              aria-label={
                dryRunLayout === 'vertical'
                  ? 'Switch Dry Run cards to horizontal layout'
                  : 'Switch Dry Run cards to vertical layout'
              }
              title={
                dryRunLayout === 'vertical'
                  ? 'Dry Run: Vertical (stacked) — click for Horizontal'
                  : 'Dry Run: Horizontal (side-by-side) — click for Vertical'
              }
            >
              <IconDryRunLayout mode={dryRunLayout} size={14} />
            </button>
          )}
          {onToggleExpandConsole && (
            <button
              type="button"
              className="ca-expand-btn"
              onClick={() => {
                soundEngine.playTick();
                onToggleExpandConsole();
              }}
              title={isConsoleExpanded ? 'Restore console height' : 'Expand Dry Run & Console view'}
              aria-label={isConsoleExpanded ? 'Restore console height' : 'Expand console'}
            >
              {isConsoleExpanded ? '⤡' : '⤢'}
            </button>
          )}
          {!isWeb && runResult && (
            <span
              key={`${runResult.exitCode}-${runResult.runtimeMs}`}
              className={`ca-exit-badge ${badgeClass}`}
              data-testid="exit-code-badge"
            >
              {runResult.timedOut ? 'Timed out' : `Exit code ${runResult.exitCode}`}
              <span style={{ opacity: 0.75 }}>· {runResult.runtimeMs}ms</span>
            </span>
          )}
        </div>
      </div>

      {!isWeb && showComplexityDetail && (
        <div className="ca-complexity-bar">
          <span>
            <strong>Estimated</strong>: Time {complexity.time}, Space {complexity.space} — {complexity.reason}
          </span>
          <button
            type="button"
            className="ca-tab-close"
            onClick={() => setShowComplexityDetail(false)}
            aria-label="Close complexity details"
          >
            <IconClose size={11} />
          </button>
        </div>
      )}

      {isWeb && activeTab === 'output' ? (
        <iframe
          ref={previewRef}
          src={previewUrl}
          className="ca-preview-iframe"
          title="Sandboxed HTML/CSS/JS Preview"
          onLoad={() => {
            const html = files.find((f) => f.name.endsWith('.html'))?.content ?? '';
            const css = files.find((f) => f.name.endsWith('.css'))?.content ?? '';
            const js = files.find((f) => f.name.endsWith('.js'))?.content ?? '';
            previewRef.current?.contentWindow?.postMessage({ type: 'RENDER_PREVIEW', html, css, js }, '*');
          }}
        />
      ) : activeTab === 'dryrun' && (!dryTrace || !currentStep) ? (
        <div className="ca-dryrun-wrap">
          <div className="ca-dryrun-empty" role="status" data-testid="dryrun-status">
            {dryLoading
              ? 'Tracing execution…'
              : dryError
                ? dryError
                : dryTrace && !dryTrace.supported
                  ? 'Dry Run not supported yet'
                  : dryTrace?.note || dryTrace?.stderr || 'No executable steps traced.'}
          </div>
        </div>
      ) : activeTab === 'dryrun' && dryTrace && currentStep ? (
        <div className="ca-dryrun-wrap">
          {(stdinHint.needsInput || hasStdin) && (
            <form
              className="ca-dryrun-stdin-bar"
              onSubmit={(e) => {
                e.preventDefault();
                soundEngine.playTick();
                onStdinChange(dryStdinDraft);
              }}
            >
              <span className="ca-dryrun-stdin-label">
                {stdinHint.prompts[0] ? stdinHint.prompts[0].trim() : 'Input'}
              </span>
              <input
                type="text"
                className="ca-dryrun-stdin-input"
                value={dryStdinDraft}
                onChange={(e) => setDryStdinDraft(e.target.value)}
                placeholder={
                  stdinHint.samples[0]
                    ? `Enter input (e.g. ${stdinHint.samples[0].value.replace(/\n/g, ' ')})…`
                    : 'Enter user input for Dry Run…'
                }
                aria-label="Dry Run user input"
              />
              <button type="submit" className="ca-dryrun-stdin-apply">
                Trace
              </button>
            </form>
          )}
          <div className="ca-dryrun-controls">
            <div className="ca-dryrun-btns">
              <button
                type="button"
                className="ca-pill ca-mini-icon ca-nudge-left" data-kl="violet"
                onClick={() => {
                  soundEngine.playTick();
                  setDryPlaying(false);
                  setDryStepIdx(0);
                }}
                aria-label="First step"
                title="First step"
              >
                <IconFirst size={12} />
              </button>
              <button
                type="button"
                className="ca-pill ca-mini-icon ca-nudge-left" data-kl="violet"
                onClick={() => {
                  soundEngine.playTick();
                  setDryPlaying(false);
                  setDryStepIdx((p) => Math.max(0, p - 1));
                }}
                aria-label="Previous step"
                title="Previous step"
              >
                <IconStepBack size={12} />
              </button>
              <button
                type="button"
                className="ca-pill ca-pill-run ca-mini-btn"
                data-kl="blue"
                onClick={() => {
                  soundEngine.playTick();
                  if (dryStepIdx >= dryTrace.steps.length - 1) setDryStepIdx(0);
                  setDryPlaying((p) => !p);
                }}
                aria-label={dryPlaying ? 'Pause dry run' : 'Play dry run'}
              >
                <MorphPlayPauseIcon playing={dryPlaying} size={12} />
                <span>{dryPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                className="ca-pill ca-mini-icon ca-nudge-right" data-kl="sky"
                onClick={() => {
                  soundEngine.playTick();
                  setDryPlaying(false);
                  setDryStepIdx((p) => Math.min(dryTrace.steps.length - 1, p + 1));
                }}
                aria-label="Next step"
                title="Next step"
              >
                <IconStepNext size={12} />
              </button>
              <button
                type="button"
                className="ca-pill ca-mini-icon ca-nudge-right" data-kl="sky"
                onClick={() => {
                  soundEngine.playTick();
                  setDryPlaying(false);
                  setDryStepIdx(dryTrace.steps.length - 1);
                }}
                aria-label="Last step"
                title="Last step"
              >
                <IconLast size={12} />
              </button>
            </div>

            <div className="ca-speed-control ca-speed-control--inline" title="Drag from Slow (0.25×) to Fast (4×) to control Dry Run playback speed">
              <span className="ca-speed-label">Slow</span>
              <input
                type="range"
                className="ca-speed-slider"
                min={0}
                max={100}
                step={5}
                value={drySpeedSlider}
                onChange={(e) => setDrySpeedSlider(Number(e.target.value))}
                aria-label="Dry run speed from slow to fast"
              />
              <span className="ca-speed-label">Fast</span>
              <button
                type="button"
                className="ca-speed-pill"
                onClick={() => {
                  soundEngine.playTick();
                  setDrySpeedSlider(50);
                }}
                title="Reset playback speed to 1.0×"
              >
                {drySpeedFactor < 1 ? `${drySpeedFactor.toFixed(2).replace(/0$/, '')}×` : `${drySpeedFactor.toFixed(1).replace(/\.0$/, '')}×`}
              </button>
            </div>

            <div className="ca-dryrun-scrub">
              <input
                type="range"
                min={0}
                max={Math.max(0, dryTrace.steps.length - 1)}
                value={dryStepIdx}
                onChange={(e) => {
                  setDryPlaying(false);
                  setDryStepIdx(Number(e.target.value));
                }}
                aria-label="Dry run step scrubber"
              />
              <span className="ca-dryrun-count">
                {currentStep.step}/{dryTrace.steps.length}
              </span>
            </div>
          </div>

          {/* Animated Execution Progress Bar */}
          <div className="ca-dryrun-progress-track" aria-hidden="true">
            <div
              className="ca-dryrun-progress-fill"
              style={{
                width: `${
                  dryTrace.steps.length > 1
                    ? Math.round((dryStepIdx / (dryTrace.steps.length - 1)) * 100)
                    : 100
                }%`
              }}
            />
          </div>

          {/* Compact Active Step Banner + Inline Execution Trail */}
          <div key={currentStep.step} className="ca-dryrun-banner ca-dryrun-banner--compact">
            <div className="ca-dryrun-line-main">
              <span className={`ca-line-chip ${currentStep.kind}`}>Line {currentStep.line}</span>
              <span
                className={`ca-kind-badge ${
                  currentStep.kind === 'print'
                    ? 'output'
                    : ['loop', 'branch', 'output', 'assign', 'init', 'input'].includes(currentStep.kind)
                      ? currentStep.kind
                      : 'default'
                }`}
              >
                {currentStep.kind || 'step'}
              </span>
              <code className="ca-dryrun-code">{currentStep.code}</code>
              <span className="ca-dryrun-action">{currentStep.action}</span>
            </div>

            {(() => {
              const start = Math.max(0, dryStepIdx - 3);
              const end = Math.min(dryTrace.steps.length, start + 5);
              const windowSteps = dryTrace.steps.slice(start, end);
              return (
                <div className="ca-dryrun-trail" aria-label="Recent execution flow">
                  {windowSteps.map((st, offset) => {
                    const idx = start + offset;
                    const isActive = idx === dryStepIdx;
                    return (
                      <React.Fragment key={`${st.step}-${idx}`}>
                        {offset > 0 && <span className="ca-trail-arrow">›</span>}
                        <button
                          type="button"
                          className={`ca-trail-node ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            setDryPlaying(false);
                            setDryStepIdx(idx);
                          }}
                          title={`Step ${st.step} · Line ${st.line}: ${st.code}`}
                        >
                          L{st.line}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <div className={`ca-dryrun-grid ca-dryrun-grid--${dryRunLayout}`}>
            <div className="ca-dryrun-panel">
              <div className="ca-dryrun-heading">Variables</div>
              {Object.keys(currentStep.vars).length === 0 ? (
                <span className="ca-dryrun-empty">No variables yet</span>
              ) : (
                <div className="ca-var-chips">
                  {Object.entries(currentStep.vars).map(([k, v]) => {
                    const changed = currentStep.changedVars.includes(k);
                    const prevStepObj = dryStepIdx > 0 ? dryTrace.steps[dryStepIdx - 1] : null;
                    const prevVal = prevStepObj?.vars?.[k];
                    const showDiff = changed && prevVal !== undefined && prevVal !== v;
                    return (
                      <div key={`${k}-${changed ? currentStep.step : 's'}`} className={`ca-var-chip ${changed ? 'changed' : ''}`}>
                        <span className="ca-var-name">{k}</span>
                        {showDiff && (
                          <>
                            <span className="ca-var-prev">{prevVal}</span>
                            <span className="ca-var-arrow">→</span>
                          </>
                        )}
                        <span className="ca-var-val">{v}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="ca-dryrun-panel">
              <div className="ca-dryrun-heading">Output so far</div>
              {(() => {
                const prevOut = dryStepIdx > 0 ? dryTrace.steps[dryStepIdx - 1]?.outputSoFar ?? '' : '';
                const curOut = currentStep.outputSoFar || '';
                const hasDelta = curOut.length > prevOut.length && curOut.startsWith(prevOut);
                return (
                  <pre className="ca-dryrun-out">
                    {curOut ? (
                      hasDelta ? (
                        <>
                          <span>{prevOut}</span>
                          <span key={currentStep.step} className="ca-dryrun-out-new">
                            {curOut.slice(prevOut.length)}
                          </span>
                        </>
                      ) : (
                        curOut
                      )
                    ) : (
                      '(none yet)'
                    )}
                    {dryStepIdx < dryTrace.steps.length - 1 && <span className="ca-dryrun-cursor" aria-hidden="true" />}
                  </pre>
                );
              })()}
              {dryTrace.note && <div className="ca-dryrun-empty">{dryTrace.note}</div>}
            </div>
          </div>
        </div>
      ) : (
        <div className="ca-console-body">
          {activeTab === 'output' ? (
            <>
              {eofCrash && (
                <div className="ca-eof-card" role="alert">
                  <div className="ca-eof-text">
                    <strong>Program waited for input (EOF)</strong>
                    <span>
                      Your code called <code>{stdinHint.readerLabel || 'nextLine()'}</code> after the Input box ran out of lines.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ca-pill ca-pill-run ca-mini-btn"
                    data-kl="blue"
                    onClick={onEditInputAndRerun}
                  >
                    Add Input &amp; Re-run
                  </button>
                </div>
              )}
              {errorBanner && <pre className="ca-stderr-pre">{errorBanner}</pre>}
              {runResult ? (
                <>
                  {runResult.stdout && (
                    <pre className="ca-output-pre" data-testid="stdout-output">
                      {interleaveStdoutWithStdin(runResult.stdout, stdin, stdinHint.prompts).map((seg, idx) =>
                        seg.kind === 'stdin' ? (
                          <span key={idx} className="ca-output-stdin-echo">
                            {seg.text}
                          </span>
                        ) : (
                          <React.Fragment key={idx}>{seg.text}</React.Fragment>
                        )
                      )}
                    </pre>
                  )}
                  {runResult.stderr && (
                    <pre className="ca-stderr-pre" data-testid="stderr-output">
                      {runResult.stderr}
                    </pre>
                  )}
                  {!runResult.stdout && !runResult.stderr && (
                    <span className="ca-console-empty">(No output)</span>
                  )}
                </>
              ) : (
                !errorBanner && (
                  <span className="ca-console-empty">
                    {showStdinNeededDot
                      ? `Reads ${stdinHint.readerLabel} — press Run to enter input and view output automatically.`
                      : 'Press Run to execute your code or open Dry Run to trace flow step-by-step.'}
                  </span>
                )
              )}
            </>
          ) : (
            <div className="ca-stdin-tab-wrap">
              {!isWeb && stdinHint.prompts.length > 0 ? (
                <form
                  className="ca-term-prompt-stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    soundEngine.playTick();
                    onRunWithStdin(stdin);
                  }}
                >
                  <div className="ca-term-prompt-head">
                    <span className="ca-term-prompt-badge">
                      <span className="ca-stdin-dot ready" aria-hidden="true" />
                      Interactive Input
                    </span>
                    <span className="ca-term-prompt-hint">Press Enter to run &amp; view Output</span>
                  </div>
                  {(() => {
                    const lines = stdin.replace(/\r\n/g, '\n').split('\n');
                    return stdinHint.prompts.map((promptText, idx) => {
                      const val = lines[idx] ?? '';
                      return (
                        <div key={`${idx}-${promptText}`} className="ca-term-prompt-row">
                          <span className="ca-term-prompt-text">{promptText}</span>
                          <input
                            ref={(el) => {
                              termInputRefs.current[idx] = el;
                            }}
                            type="text"
                            className="ca-term-prompt-input"
                            value={val}
                            onChange={(e) => {
                              const nextLines = [...lines];
                              while (nextLines.length <= idx) nextLines.push('');
                              nextLines[idx] = e.target.value;
                              onStdinChange(nextLines.join('\n'));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const nextEmptyIdx = stdinHint.prompts.findIndex((_, pIdx) => pIdx > idx && !(lines[pIdx] ?? '').trim());
                                if (idx < stdinHint.prompts.length - 1) {
                                  termInputRefs.current[idx + 1]?.focus();
                                } else if (nextEmptyIdx !== -1) {
                                  termInputRefs.current[nextEmptyIdx]?.focus();
                                } else {
                                  const anyEarlierEmpty = stdinHint.prompts.findIndex((_, pIdx) => !(lines[pIdx] ?? '').trim());
                                  if (anyEarlierEmpty !== -1 && stdinHint.prompts.length > 1) {
                                    termInputRefs.current[anyEarlierEmpty]?.focus();
                                  } else {
                                    soundEngine.playTick();
                                    onRunWithStdin(stdin);
                                  }
                                }
                              } else if (e.key === 'Escape' && stdinPromptOpen) {
                                e.preventDefault();
                                onDismissStdinPrompt();
                              }
                            }}
                            placeholder="Type value…"
                            aria-label={promptText}
                          />
                        </div>
                      );
                    });
                  })()}
                  {stdinHint.samples.length > 0 && (
                    <div className="ca-stdin-samples">
                      <span className="ca-stdin-samples-label">Quick try:</span>
                      {stdinHint.samples.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          className="ca-sample-chip"
                          onClick={() => {
                            soundEngine.playTick();
                            onRunWithStdin(s.value);
                          }}
                          title={`Fill "${s.value.replace(/\n/g, ' ↵ ')}" and run`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </form>
              ) : (
                <>
                  {!isWeb && stdinHint.samples.length > 0 && (
                    <div className="ca-stdin-samples" style={{ marginBottom: 8 }}>
                      <span className="ca-stdin-samples-label">Quick try:</span>
                      {stdinHint.samples.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          className="ca-sample-chip"
                          onClick={() => {
                            soundEngine.playTick();
                            onRunWithStdin(s.value);
                          }}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={promptInputRef}
                    className="ca-stdin-area"
                    value={stdin}
                    onChange={(e) => onStdinChange(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        soundEngine.playTick();
                        onRunWithStdin(stdin);
                      } else if (
                        !e.shiftKey &&
                        e.key === 'Enter' &&
                        stdinPromptOpen &&
                        !stdin.includes('\n') &&
                        stdin.trim().length > 0
                      ) {
                        e.preventDefault();
                        soundEngine.playTick();
                        onRunWithStdin(stdin);
                      }
                    }}
                    placeholder="Enter program stdin here — press Enter or Ctrl+Enter to run and jump to Output..."
                    aria-label="Standard input"
                  />

                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
