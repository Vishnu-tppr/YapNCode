import React, { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import type { CursorBlinking, CursorSmoothCaretAnimation, MinimapAutohide } from '../shared/types';
import { YAPNCODE_THEME_NAME, registerDarkModernTheme } from './monacoTheme';

let monacoInitialized = false;

function resolveWorkerUrl(fileName: string): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(`workers/${fileName}`);
  }
  return `./workers/${fileName}`;
}

function initMonacoOnce(): void {
  if (monacoInitialized) return;
  monacoInitialized = true;

  (self as unknown as { MonacoEnvironment?: monaco.Environment }).MonacoEnvironment = {
    getWorker(_workerId: string, label: string): Worker {
      let fileName = 'editor.worker.js';
      if (label === 'json') fileName = 'json.worker.js';
      else if (label === 'css' || label === 'scss' || label === 'less') fileName = 'css.worker.js';
      else if (label === 'html' || label === 'handlebars' || label === 'razor') fileName = 'html.worker.js';
      else if (label === 'typescript' || label === 'javascript') fileName = 'ts.worker.js';
      return new Worker(resolveWorkerUrl(fileName));
    }
  };

  registerDarkModernTheme(monaco);
}

export interface DryRunEditorHighlight {
  line: number;
  kind: string;
  action?: string;
  step: number;
}

interface EditorPaneProps {
  value: string;
  language: string;
  fontSize: number;
  wordWrap: boolean;
  minimapEnabled: boolean;
  minimapAutohide: MinimapAutohide;
  cursorBlinking: CursorBlinking;
  cursorSmoothCaretAnimation: CursorSmoothCaretAnimation;
  dryRunHighlight?: DryRunEditorHighlight | null;
  onChange: (nextValue: string) => void;
  onRunShortcut: () => void;
}

export const EditorPane: React.FC<EditorPaneProps> = ({
  value,
  language,
  fontSize,
  wordWrap,
  minimapEnabled,
  minimapAutohide,
  cursorBlinking,
  cursorSmoothCaretAnimation,
  dryRunHighlight,
  onChange,
  onRunShortcut
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const dryRunDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const isApplyingPropRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRunShortcut);
  onChangeRef.current = onChange;
  onRunRef.current = onRunShortcut;

  useEffect(() => {
    initMonacoOnce();
    if (!containerRef.current) return;

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language,
      theme: YAPNCODE_THEME_NAME,
      fontSize,
      fontFamily: '"SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace',
      lineNumbers: 'on',
      wordWrap: wordWrap ? 'on' : 'off',
      wrappingIndent: 'indent',
      wrappingStrategy: 'advanced',
      minimap: {
        enabled: minimapEnabled,
        autohide: minimapAutohide === 'mouseover'
      },
      scrollBeyondLastLine: true,
      glyphMargin: false,
      folding: false,
      lineNumbersMinChars: 3,
      lineDecorationsWidth: 8,
      automaticLayout: true,
      tabSize: 4,
      padding: { top: 10, bottom: 10 },
      renderLineHighlight: 'line',
      smoothScrolling: true,
      cursorBlinking,
      cursorSmoothCaretAnimation,
      overviewRulerBorder: false,
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      scrollbar: {
        vertical: 'auto',
        horizontal: 'auto',
        verticalScrollbarSize: 7,
        horizontalScrollbarSize: 7,
        useShadows: false
      }
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current();
    });

    const disposable = editor.onDidChangeModelContent(() => {
      if (isApplyingPropRef.current) return;
      onChangeRef.current(editor.getValue());
    });

    let scrollHideTimer: number | null = null;
    const scrollDisposable = editor.onDidScrollChange((e) => {
      if (!e.scrollTopChanged && !e.scrollLeftChanged) return;
      const host = containerRef.current;
      if (!host) return;
      host.classList.add('ca-editor-scrolling');
      if (scrollHideTimer !== null) window.clearTimeout(scrollHideTimer);
      scrollHideTimer = window.setTimeout(() => {
        host.classList.remove('ca-editor-scrolling');
        scrollHideTimer = null;
      }, 850);
    });

    editorRef.current = editor;
    dryRunDecorationsRef.current = editor.createDecorationsCollection();
    return () => {
      if (scrollHideTimer !== null) window.clearTimeout(scrollHideTimer);
      dryRunDecorationsRef.current?.clear();
      dryRunDecorationsRef.current = null;
      scrollDisposable.dispose();
      disposable.dispose();
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.getValue() !== value) {
      isApplyingPropRef.current = true;
      try {
        editor.setValue(value);
      } finally {
        isApplyingPropRef.current = false;
      }
    }
  }, [value]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  useEffect(() => {
    editorRef.current?.updateOptions({
      fontSize,
      wordWrap: wordWrap ? 'on' : 'off',
      wrappingIndent: 'indent',
      minimap: {
        enabled: minimapEnabled,
        autohide: minimapAutohide === 'mouseover'
      },
      cursorBlinking,
      cursorSmoothCaretAnimation
    });
  }, [fontSize, wordWrap, minimapEnabled, minimapAutohide, cursorBlinking, cursorSmoothCaretAnimation]);

  useEffect(() => {
    const editor = editorRef.current;
    const collection = dryRunDecorationsRef.current;
    if (!editor || !collection) return;
    const model = editor.getModel();
    if (!dryRunHighlight || !model || dryRunHighlight.line < 1 || dryRunHighlight.line > model.getLineCount()) {
      collection.clear();
      return;
    }

    const line = dryRunHighlight.line;
    const rawKind = (dryRunHighlight.kind || '').toLowerCase();
    const kindCls =
      rawKind === 'print'
        ? 'output'
        : ['output', 'loop', 'branch', 'assign', 'init', 'input'].includes(rawKind)
          ? rawKind
          : 'default';
    const pulseCls = dryRunHighlight.step % 2 === 0 ? 'ca-monaco-pulse-a' : 'ca-monaco-pulse-b';
    const actionLabel =
      dryRunHighlight.action && !/^Line \d+$/i.test(dryRunHighlight.action.trim())
        ? `  ↳ ${dryRunHighlight.action.trim()}`
        : '';
    const lineEndCol = model.getLineMaxColumn(line);

    const decorations: monaco.editor.IModelDeltaDecoration[] = [
      {
        range: new monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: `ca-monaco-dryrun-line ca-monaco-kind-${kindCls} ${pulseCls}`,
          linesDecorationsClassName: `ca-monaco-dryrun-gutter ca-monaco-kind-${kindCls}`,
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
        }
      }
    ];

    if (actionLabel) {
      decorations.push({
        range: new monaco.Range(line, lineEndCol, line, lineEndCol),
        options: {
          after: {
            content: actionLabel,
            inlineClassName: `ca-monaco-dryrun-inline ca-monaco-kind-${kindCls} ${pulseCls}`
          },
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
        }
      });
    }

    collection.set(decorations);
    editor.revealLineInCenterIfOutsideViewport(line, monaco.editor.ScrollType.Smooth);
  }, [dryRunHighlight, value]);

  const scrollAutoHideCls = minimapEnabled && minimapAutohide === 'scroll' ? 'ca-minimap-scroll-autohide' : '';

  return (
    <div
      ref={containerRef}
      className={`ca-editor-wrap ${scrollAutoHideCls}`.trim()}
      data-testid="monaco-container"
    />
  );
};
