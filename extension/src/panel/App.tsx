import { detectStdinRequirement } from './stdinDetector';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LANGUAGES,
  iconKeyForFile,
  languageIdForFile,
  monacoLanguageForFile
} from '../shared/languages';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STUDY_DESK,
  createDefaultWorkspace,
  loadSettings,
  loadStudyDesk,
  loadWorkspace,
  saveSettings,
  saveStudyDesk,
  saveWorkspace
} from '../shared/storage';
import type {
  YapNCodeSettings,
  CodeBookmark,
  LanguageId,
  PanelToParentMessage,
  ParentToPanelMessage,
  RunResult,
  StudyDeskState,
  SyncConflict,
  VideoWorkspace
} from '../shared/types';
import { runInCloud } from './cloudRunner';
import { CompanionClient, CompanionHttpError } from './companionClient';
import { analyzeComplexity } from './complexityAnalyzer';
import { ConsolePane, type ConsoleTab } from './ConsolePane';
import { mapCompanionDryRunTrace, runLocalBrowserDryRun, type DryRunTrace } from './dryRunEngine';
import { ConflictModal } from './ConflictModal';
import { EditorPane, type DryRunEditorHighlight } from './EditorPane';
import {
  checkSyncFolderStatus,
  listSyncFolderFiles,
  openFolderSyncPicker,
  readSyncFolderFile,
  requestSyncFolderPermission,
  writeSyncFolderFileDetailed,
  type DiskFileEntry
} from './folderSync';
import {
  IconCheck,
  IconClose,
  IconDownloadZip,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconRewind5,
  IconSettings,
  IconStudyBook,
  MorphBookmarkIcon,
  MorphFolderIcon,
  MorphPlayPauseIcon,
  MorphRunIcon,
  type RunMorphState,
} from './HandDrawnIcons';
import { BRAND_ICONS, getMaterialIconUrl } from './icons';
import { CustomDropdown, type DropdownOption } from './CustomDropdown';
import { SettingsModal } from './SettingsModal';
import { soundEngine } from './soundEngine';
import { FooterTimerWidget, KiyotakaTimeUpModal, useFocusTimer } from './FocusTimer';
import { StudyDeskDrawer } from './StudyDeskDrawer';
import { attachToolbarMicroInteractions } from './microInteractions';
import { exportWorkspaceAsZip } from './zipExport';

function formatTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getAllowedParentOrigin(): string {
  try {
    if (document.referrer) {
      const refOrigin = new URL(document.referrer).origin;
      if (refOrigin === 'https://www.youtube.com' || refOrigin === 'https://m.youtube.com') {
        return refOrigin;
      }
    }
  } catch {
    // ignore malformed referrer
  }
  return 'https://www.youtube.com';
}

function sendToHost(msg: PanelToParentMessage): void {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(msg, getAllowedParentOrigin());
  }
}

function buildAntigravityDeepLink(fileName: string, languageLabel: string, code: string): string {
  const snippet = code.length > 2600 ? `${code.slice(0, 2600)}\n// ... (truncated)` : code;
  const prompt = `Open and help me continue this ${languageLabel} file (${fileName}) from YapNCode:\n\n\`\`\`${languageLabel.toLowerCase()}\n${snippet}\n\`\`\``;
  return `antigravity://open?prompt=${encodeURIComponent(prompt)}`;
}

function extractJavaClassName(code: string): string | null {
  const pubMatch = code.match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
  if (pubMatch) return pubMatch[1];
  const anyMatch = code.match(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\b/m);
  return anyMatch ? anyMatch[1] : null;
}

const SWIPE_DELETE_THRESHOLD = 72;

const SwipeableBookmarkRow: React.FC<{
  bm: CodeBookmark;
  onJump: (bm: CodeBookmark) => void;
  onDelete: (id: string) => void;
}> = ({ bm, onJump, onDelete }) => {
  const [offsetX, setOffsetX] = useState(0);
  const offsetXRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const startXRef = useRef<number | null>(null);
  const movedRef = useRef(false);
  const deletedRef = useRef(false);
  const deleteTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
  }, []);

  const triggerDelete = () => {
    if (deletedRef.current) return;
    deletedRef.current = true;
    setRemoving(true);
    deleteTimerRef.current = window.setTimeout(() => onDelete(bm.id), 180);
  };

  return (
    <div className="ca-bm-swipe-wrap" data-testid={`bookmark-row-${bm.id}`}>
      <div className="ca-bm-swipe-bg" aria-hidden="true">
        <span>Delete</span>
      </div>
      <div
        className={`ca-bm-swipe-card ${dragging ? 'is-dragging' : ''} ${removing ? 'is-removing' : ''}`}
        style={{ transform: `translateX(${offsetX}px)` }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('button.ca-bm-del-btn')) return;
          startXRef.current = e.clientX;
          movedRef.current = false;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (startXRef.current === null) return;
          const dx = e.clientX - startXRef.current;
          if (Math.abs(dx) > 6) movedRef.current = true;
          const nextOffset = dx < 0 ? Math.max(-140, dx) : 0;
          offsetXRef.current = nextOffset;
          setOffsetX(nextOffset);
        }}
        onPointerUp={(e) => {
          if (startXRef.current === null) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          const finalOffset = offsetXRef.current;
          startXRef.current = null;
          setDragging(false);
          if (finalOffset <= -SWIPE_DELETE_THRESHOLD) {
            triggerDelete();
          } else {
            offsetXRef.current = 0;
            setOffsetX(0);
          }
        }}
        onPointerCancel={() => {
          startXRef.current = null;
          setDragging(false);
          setOffsetX(0);
        }}
      >
        <button
          type="button"
          className="ca-bm-jump-btn"
          onClick={() => {
            if (movedRef.current) return;
            onJump(bm);
          }}
          title="Click to seek video · Swipe left to delete"
        >
          {bm.label}
        </button>
        <button
          type="button"
          className="ca-bm-del-btn"
          aria-label={`Delete bookmark ${bm.label}`}
          title="Delete bookmark"
          onClick={(e) => {
            e.stopPropagation();
            triggerDelete();
          }}
        >
          <IconClose size={11} />
        </button>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const [settings, setSettings] = useState<YapNCodeSettings>(DEFAULT_SETTINGS);
  const [workspace, setWorkspace] = useState<VideoWorkspace>(() =>
    createDefaultWorkspace('default_video', 'java')
  );
  const [studyDesk, setStudyDesk] = useState<StudyDeskState>(DEFAULT_STUDY_DESK);
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('output');
  const [dryRunHighlight, setDryRunHighlight] = useState<DryRunEditorHighlight | null>(null);
  const [consoleHeightPct, setConsoleHeightPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('yapncode:consoleHeightPct'));
      if (Number.isFinite(saved) && saved >= 20 && saved <= 75) return saved;
    } catch { /* ignore */ }
    return 38;
  });
  const [resizingConsole, setResizingConsole] = useState(false);
  const [consoleDock, setConsoleDock] = useState<'bottom' | 'right'>(() => {
    try {
      const saved = localStorage.getItem('yapncode:consoleDock');
      if (saved === 'right' || saved === 'bottom') return saved;
    } catch { /* ignore */ }
    return 'bottom';
  });
  const [consoleWidthPct, setConsoleWidthPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('yapncode:consoleWidthPct'));
      if (Number.isFinite(saved) && saved >= 28 && saved <= 68) return saved;
    } catch { /* ignore */ }
    return 46;
  });
  const focusTimer = useFocusTimer();
  const [dockDropTarget, setDockDropTarget] = useState<'bottom' | 'right' | null>(null);
  const mainSplitRef = useRef<HTMLDivElement | null>(null);

  const handleStartDockDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('input, select, a, .ca-dryrun-layout-btn, .ca-expand-btn, .ca-complexity-pill')) return;
    const splitEl = mainSplitRef.current;
    if (!splitEl) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let activeDrag = false;
    let lastTarget: 'bottom' | 'right' | null = null;

    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!activeDrag && dist < 14) return;
      activeDrag = true;
      const rect = splitEl.getBoundingClientRect();
      const relX = (ev.clientX - rect.left) / Math.max(1, rect.width);
      const relY = (ev.clientY - rect.top) / Math.max(1, rect.height);
      const target: 'bottom' | 'right' = relX > 0.56 && relY < 0.78 ? 'right' : 'bottom';
      if (target !== lastTarget) {
        lastTarget = target;
        setDockDropTarget(target);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (activeDrag && lastTarget) {
        soundEngine.playTick();
        setConsoleDock(lastTarget);
        try { localStorage.setItem('yapncode:consoleDock', lastTarget); } catch { /* ignore */ }
        const suppressClick = (ce: MouseEvent) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        window.addEventListener('click', suppressClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', suppressClick, { capture: true }), 80);
      }
      setDockDropTarget(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);
  const panelShellRef = useRef<HTMLDivElement | null>(null);
  const tabsBarRef = useRef<HTMLElement | null>(null);
  const tabsDragRef = useRef<{ dragging: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    dragging: false, startX: 0, scrollLeft: 0, moved: false
  });
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [runMorphState, setRunMorphState] = useState<RunMorphState>('idle');
  const [bookmarkJustSaved, setBookmarkJustSaved] = useState(false);
  const runMorphTimerRef = useRef<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [savedLabel, setSavedLabel] = useState<'Saved' | 'Saving…' | 'Synced' | 'Reconnect Folder' | 'Conflict'>('Saved');
  const [folderSyncNote, setFolderSyncNote] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [showStudyDesk, setShowStudyDesk] = useState(false);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [conflict, setConflict] = useState<SyncConflict | null>(null);
  const [previewTrigger, setPreviewTrigger] = useState(0);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [videoPaused, setVideoPaused] = useState(true);
  const [zipToast, setZipToast] = useState(false);
  const [stdinPromptOpen, setStdinPromptOpen] = useState(false);

  // Inline tab rename state
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Local folder sync state (e.g. your local coding folder)
  const [folderStatus, setFolderStatus] = useState<{
    connected: boolean;
    needsReconnect: boolean;
    folderName: string | null;
  }>({ connected: false, needsReconnect: false, folderName: null });
  const [folderFiles, setFolderFiles] = useState<DiskFileEntry[]>([]);

  const saveTimerRef = useRef<number | null>(null);
  const pendingSyncFileRef = useRef<string | undefined>(undefined);
  const navSeqRef = useRef<number>(0);
  const classSyncTimerRef = useRef<number | null>(null);
  const runSeqRef = useRef(0);
  const runningRef = useRef(false);
  const runAbortRef = useRef<AbortController | null>(null);
  const settingsRef = useRef<YapNCodeSettings>(settings);
  settingsRef.current = settings;
  const workspaceRef = useRef<VideoWorkspace>(workspace);
  workspaceRef.current = workspace;

  const clearClassSyncTimer = useCallback(() => {
    if (classSyncTimerRef.current) {
      window.clearTimeout(classSyncTimerRef.current);
      classSyncTimerRef.current = null;
    }
  }, []);

  const cancelActiveRun = useCallback((clearOutput = true) => {
    runSeqRef.current += 1;
    if (runAbortRef.current) {
      runAbortRef.current.abort();
      runAbortRef.current = null;
    }
    if (runMorphTimerRef.current) {
      window.clearTimeout(runMorphTimerRef.current);
      runMorphTimerRef.current = null;
    }
    runningRef.current = false;
    setRunning(false);
    setRunMorphState('idle');
    if (clearOutput) {
      setRunResult(null);
      setErrorBanner(null);
      setStdinPromptOpen(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (classSyncTimerRef.current) window.clearTimeout(classSyncTimerRef.current);
      if (runMorphTimerRef.current) window.clearTimeout(runMorphTimerRef.current);
      if (runAbortRef.current) runAbortRef.current.abort();
    };
  }, []);

  const companion = useMemo(() => new CompanionClient(settings), [settings]);

  const refreshFolderSync = useCallback(async () => {
    const status = await checkSyncFolderStatus();
    setFolderStatus(status);
    if (status.connected) {
      const files = await listSyncFolderFiles();
      setFolderFiles(files);
    } else {
      setFolderFiles([]);
    }
  }, []);

  // Silent zero-copy auto-pairing helper (only used if local companion is running)
  const attemptAutoPair = useCallback(async (baseSettings?: YapNCodeSettings): Promise<CompanionClient | null> => {
    const current = baseSettings ?? settingsRef.current;
    const probe = new CompanionClient(current);
    try {
      const token = await probe.autoPair();
      const updated: YapNCodeSettings = { ...current, pairingToken: token };
      settingsRef.current = updated;
      setSettings(updated);
      await saveSettings(updated);
      return new CompanionClient(updated);
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    return attachToolbarMicroInteractions();
  }, []);

  // Load initial settings, Study Desk state, folder sync status, and default workspace
  useEffect(() => {
    void (async () => {
      const [s, ws, desk] = await Promise.all([
        loadSettings(),
        loadWorkspace('default_video'),
        loadStudyDesk()
      ]);
      settingsRef.current = s;
      setSettings(s);
      soundEngine.setEnabled(s.soundEnabled);
      soundEngine.setVolume(s.soundVolume ?? 0.75);
      setWorkspace(ws);
      setStudyDesk(desk);
      await refreshFolderSync();
      if (s.executionMode !== 'cloud' && !s.pairingToken) {
        await attemptAutoPair(s);
      }
    })();
  }, [attemptAutoPair, refreshFolderSync]);

  // Listen for folder-connected notification from sync.html (both postMessage & chrome.runtime.onMessage)
  // and immediately flush ALL open files to the connected folder via unpartitioned background worker.
  useEffect(() => {
    const flushAllOpenFiles = () => {
      soundEngine.playSuccessChime();
      void (async () => {
        const ws = workspaceRef.current;
        let savedCount = 0;
        let folderName: string | null = null;
        let lastErr: string | null = null;
        for (const f of ws.files) {
          const writeRes = await writeSyncFolderFileDetailed(f.name, f.content);
          if (writeRes.ok) {
            savedCount += 1;
            folderName = writeRes.folderName ?? folderName;
          } else if (writeRes.errorMessage) {
            lastErr = writeRes.errorMessage;
          }
        }
        if (savedCount > 0) {
          setSavedLabel('Synced');
          setFolderSyncNote(
            savedCount === 1
              ? `Saved ${ws.files[0]?.name ?? 'file'} to ${folderName ?? 'folder'}`
              : `Synced ${savedCount} files to ${folderName ?? 'folder'}`
          );
        } else if (lastErr) {
          setFolderSyncNote(`Sync error: ${lastErr}`);
        }
        await refreshFolderSync();
      })();
    };

    const onSyncMsg = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string } | undefined;
      if (data?.source === 'yapncode-sync' && data.type === 'FOLDER_CONNECTED') {
        flushAllOpenFiles();
      }
    };
    window.addEventListener('message', onSyncMsg);

    const onRuntimeMsg = (msg: unknown) => {
      const data = msg as { source?: string; type?: string } | undefined;
      if (data?.type === 'YAPNCODE_FOLDER_CONNECTED') {
        flushAllOpenFiles();
      }
    };
    const hasRuntimeOnMessage = typeof chrome !== 'undefined' && Boolean(chrome.runtime?.onMessage);
    if (hasRuntimeOnMessage) {
      chrome.runtime.onMessage.addListener(onRuntimeMsg);
    }

    return () => {
      window.removeEventListener('message', onSyncMsg);
      if (hasRuntimeOnMessage) {
        chrome.runtime.onMessage.removeListener(onRuntimeMsg);
      }
    };
  }, [refreshFolderSync]);

  // Listen for YouTube host messages (video navigation, live play/pause & timestamp state)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const isTrustedOrigin =
        event.origin === 'https://www.youtube.com' ||
        event.origin === 'https://m.youtube.com' ||
        event.origin === window.location.origin;
      if (!isTrustedOrigin || (window.parent !== window && event.source !== window.parent)) return;
      const data = event.data as ParentToPanelMessage | undefined;
      if (!data || data.source !== 'yapncode-host') return;

      if (data.type === 'VIDEO_CHANGED' && data.videoId) {
        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        pendingSyncFileRef.current = undefined;
        clearClassSyncTimer();
        cancelActiveRun(true);
        const seq = ++navSeqRef.current;
        void (async () => {
          const loaded = await loadWorkspace(data.videoId);
          if (navSeqRef.current !== seq) return;
          setWorkspace(loaded);
        })();
      } else if (data.type === 'VIDEO_STATE') {
        setVideoTimeSec(data.currentTime);
        setVideoPaused(data.paused);
      }
    };
    window.addEventListener('message', onMessage);
    sendToHost({ source: 'yapncode-panel', type: 'PANEL_READY' });
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Keyboard shortcuts inside editor iframe: Alt+K (play/pause), Alt+J (-5s rewind)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.shiftKey && !e.ctrlKey && e.code === 'KeyK') {
        e.preventDefault();
        soundEngine.playTick();
        sendToHost({ source: 'yapncode-panel', type: 'VIDEO_CMD', action: 'togglePlay' });
      } else if (e.altKey && !e.shiftKey && !e.ctrlKey && e.code === 'KeyJ') {
        e.preventDefault();
        soundEngine.playTick();
        sendToHost({ source: 'yapncode-panel', type: 'VIDEO_CMD', action: 'seekBy', value: -5 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeFileObj = useMemo(
    () => workspace.files.find((f) => f.name === workspace.activeFile) ?? workspace.files[0],
    [workspace]
  );

  // Active language always follows the currently selected tab's extension
  const activeLangId = useMemo(
    () => languageIdForFile(activeFileObj.name, workspace.languageId),
    [activeFileObj.name, workspace.languageId]
  );

  // Real-time zero-AI Time & Space Complexity analysis
  const stdinHint = useMemo(
    () => detectStdinRequirement(activeFileObj.content, activeLangId),
    [activeFileObj.content, activeLangId]
  );

  const complexity = useMemo(
    () => analyzeComplexity(activeFileObj.content, activeLangId),
    [activeFileObj.content, activeLangId]
  );

  // Debounced autosave to chrome.storage.local + local folder sync + optional companion sync
  const scheduleAutosave = useCallback(
    (nextWs: VideoWorkspace, changedFileName?: string) => {
      setSavedLabel('Saving…');
      if (changedFileName) {
        pendingSyncFileRef.current = changedFileName;
      }
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        const fileToSync = pendingSyncFileRef.current;
        pendingSyncFileRef.current = undefined;
        await saveWorkspace(nextWs);

        let syncedToFolder = false;
        let folderNeedsReconnect = false;
        if (fileToSync) {
          const target = nextWs.files.find((f) => f.name === fileToSync);
          if (target) {
            const writeRes = await writeSyncFolderFileDetailed(target.name, target.content);
            if (writeRes.ok) {
              syncedToFolder = true;
              void refreshFolderSync();
            } else if (writeRes.reason === 'permission_needed') {
              folderNeedsReconnect = true;
              setFolderStatus({
                connected: false,
                needsReconnect: true,
                folderName: writeRes.folderName ?? null
              });
            }
          }
        }

        if (settings.autoSyncDisk && settings.pairingToken && fileToSync) {
          const target = nextWs.files.find((f) => f.name === fileToSync);
          if (target) {
            try {
              const res = await companion.writeWorkspaceFile(
                nextWs.videoId,
                target.name,
                target.content,
                target.lastSyncedSha256,
                false
              );
              if (res.status === 'conflict' && res.diskContent !== undefined && res.diskSha256) {
                setSavedLabel('Conflict');
                setConflict({
                  fileName: target.name,
                  editorContent: target.content,
                  diskContent: res.diskContent,
                  diskSha256: res.diskSha256
                });
                return;
              }
              setWorkspace((prev) => ({
                ...prev,
                files: prev.files.map((f) =>
                  f.name === target.name ? { ...f, lastSyncedSha256: res.sha256 } : f
                )
              }));
            } catch {
              // Companion offline: local chrome.storage / folder sync still succeeded
            }
          }
        }
        setSavedLabel(
          syncedToFolder ? 'Synced' : folderNeedsReconnect ? 'Reconnect Folder' : 'Saved'
        );
      }, 350);
    },
    [companion, refreshFolderSync, settings.autoSyncDisk, settings.pairingToken]
  );

  const handleCodeChange = useCallback(
    (nextContent: string) => {
      setWorkspace((prev) => {
        const nextFiles = prev.files.map((f) =>
          f.name === prev.activeFile ? { ...f, content: nextContent } : f
        );
        const next: VideoWorkspace = {
          ...prev,
          files: nextFiles
        };
        scheduleAutosave(next, prev.activeFile);
        return next;
      });

      // Auto-sync Java class name -> filename (debounced so it never jitters mid-word)
      if (activeFileObj.name.toLowerCase().endsWith('.java')) {
        const sourceFileName = activeFileObj.name;
        clearClassSyncTimer();
        classSyncTimerRef.current = window.setTimeout(() => {
          const className = extractJavaClassName(nextContent);
          if (!className) return;
          const desiredName = `${className}.java`;
          setWorkspace((prev) => {
            if (prev.activeFile !== sourceFileName) return prev;
            if (prev.activeFile === desiredName) return prev;
            if (prev.files.some((f) => f.name === desiredName)) return prev;
            const renamedFiles = prev.files.map((f) =>
              f.name === sourceFileName ? { ...f, name: desiredName } : f
            );
            const nextWs: VideoWorkspace = {
              ...prev,
              files: renamedFiles,
              activeFile: desiredName
            };
            scheduleAutosave(nextWs, desiredName);
            return nextWs;
          });
        }, 550);
      }
    },
    [activeFileObj.name, clearClassSyncTimer, scheduleAutosave]
  );

  // Multi-language tabs: keep all existing tabs open! Switch to existing tab of target language or add a new tab beside them.
  const handleLanguageChange = (nextLang: LanguageId) => {
    soundEngine.playTick();
    clearClassSyncTimer();
    cancelActiveRun(true);

    const existingTab = workspace.files.find((f) => languageIdForFile(f.name, workspace.languageId) === nextLang);
    if (existingTab) {
      const nextWs: VideoWorkspace = {
        ...workspace,
        languageId: nextLang,
        activeFile: existingTab.name
      };
      setWorkspace(nextWs);
      scheduleAutosave(nextWs);
      return;
    }

    const def = LANGUAGES[nextLang];
    const newFiles = def.defaultFiles.map((df) => {
      let name = df.name;
      let counter = 2;
      while (workspace.files.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
        const dot = df.name.lastIndexOf('.');
        name = dot >= 0 ? `${df.name.slice(0, dot)}${counter}${df.name.slice(dot)}` : `${df.name}${counter}`;
        counter++;
      }
      return { ...df, name };
    });

    const nextWs: VideoWorkspace = {
      ...workspace,
      languageId: nextLang,
      files: [...workspace.files, ...newFiles],
      activeFile: newFiles[0].name
    };
    setWorkspace(nextWs);
    setRunResult(null);
    setErrorBanner(null);
    scheduleAutosave(nextWs, newFiles[0].name);
  };

  const handleSelectTab = (fileName: string) => {
    if (fileName === workspace.activeFile) return;
    soundEngine.playTick();
    clearClassSyncTimer();
    cancelActiveRun(true);
    const nextLang = languageIdForFile(fileName, workspace.languageId);
    setWorkspace((prev) => ({
      ...prev,
      languageId: nextLang,
      activeFile: fileName
    }));
  };

  const handleStartRename = (fileName: string) => {
    soundEngine.playTick();
    setRenamingFile(fileName);
    setRenameDraft(fileName);
  };

  const handleCommitRename = () => {
    if (!renamingFile) return;
    clearClassSyncTimer();
    const cleaned = renameDraft.trim().replace(/[\\/:*?"<>|]/g, '');
    const oldName = renamingFile;
    setRenamingFile(null);

    if (!cleaned || cleaned === oldName) return;
    if (workspace.files.some((f) => f.name.toLowerCase() === cleaned.toLowerCase())) return;

    const nextLang = languageIdForFile(cleaned, workspace.languageId);
    const oldStem = oldName.replace(/\.java$/i, '');
    const newStem = cleaned.replace(/\.java$/i, '');

    const nextFiles = workspace.files.map((f) => {
      if (f.name !== oldName) return f;
      let content = f.content;
      // If manually renaming a Java file to a valid identifier, keep public class in sync
      if (
        oldName.toLowerCase().endsWith('.java') &&
        cleaned.toLowerCase().endsWith('.java') &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(newStem)
      ) {
        content = content.replace(new RegExp(`\\b(public\\s+class\\s+)${oldStem}\\b`), `$1${newStem}`);
      }
      return {
        ...f,
        name: cleaned,
        language: monacoLanguageForFile(cleaned, LANGUAGES[nextLang].monacoLanguage),
        content
      };
    });

    const nextWs: VideoWorkspace = {
      ...workspace,
      languageId: nextLang,
      files: nextFiles,
      activeFile: workspace.activeFile === oldName ? cleaned : workspace.activeFile
    };
    setWorkspace(nextWs);
    scheduleAutosave(nextWs, cleaned);
  };

  const handleAddFile = () => {
    soundEngine.playTick();
    clearClassSyncTimer();
    cancelActiveRun(true);
    const extMap: Record<LanguageId, string> = {
      java: '.java',
      python: '.py',
      c: '.c',
      cpp: '.cpp',
      javascript: '.js',
      web: '.js'
    };
    let idx = workspace.files.length + 1;
    let nextName = `Helper${idx}${extMap[activeLangId]}`;
    while (workspace.files.some((f) => f.name.toLowerCase() === nextName.toLowerCase())) {
      idx++;
      nextName = `Helper${idx}${extMap[activeLangId]}`;
    }
    const starter =
      activeLangId === 'java'
        ? `public class Helper${idx} {\n    public static void main(String[] args) {\n        \n    }\n}\n`
        : '';
    const nextWs: VideoWorkspace = {
      ...workspace,
      files: [
        ...workspace.files,
        {
          name: nextName,
          language: monacoLanguageForFile(nextName, LANGUAGES[activeLangId].monacoLanguage),
          content: starter
        }
      ],
      activeFile: nextName
    };
    setWorkspace(nextWs);
    scheduleAutosave(nextWs, nextName);
  };

  const handleCloseFile = (fileName: string) => {
    if (workspace.files.length <= 1) return;
    soundEngine.playTick();
    clearClassSyncTimer();
    if (workspace.activeFile === fileName) {
      cancelActiveRun(true);
    }
    const remaining = workspace.files.filter((f) => f.name !== fileName);
    const nextActive = workspace.activeFile === fileName ? remaining[0].name : workspace.activeFile;
    const nextWs: VideoWorkspace = {
      ...workspace,
      languageId: languageIdForFile(nextActive, workspace.languageId),
      files: remaining,
      activeFile: nextActive
    };
    setWorkspace(nextWs);
    scheduleAutosave(nextWs);
  };

  const handlePullDiskFile = async (fileName: string) => {
    const content = await readSyncFolderFile(fileName);
    if (content === null) return;
    soundEngine.playBookmarkSnap();
    clearClassSyncTimer();
    cancelActiveRun(true);
    const fileLang = languageIdForFile(fileName, workspace.languageId);
    const exists = workspace.files.some((f) => f.name === fileName);
    const nextFiles = exists
      ? workspace.files.map((f) => (f.name === fileName ? { ...f, content } : f))
      : [
          ...workspace.files,
          {
            name: fileName,
            language: monacoLanguageForFile(fileName, LANGUAGES[fileLang].monacoLanguage),
            content
          }
        ];
    const nextWs: VideoWorkspace = {
      ...workspace,
      languageId: fileLang,
      files: nextFiles,
      activeFile: fileName
    };
    setWorkspace(nextWs);
    setShowFolderModal(false);
    setRunResult(null);
    scheduleAutosave(nextWs);
  };

  const handleRun = useCallback(async (overrideStdin?: string, allowEmptyStdin = false) => {
    if (runningRef.current) return;
    soundEngine.playTick();
    setErrorBanner(null);

    if (activeLangId === 'web') {
      setConsoleTab('output');
      setStdinPromptOpen(false);
      setPreviewTrigger((n) => n + 1);
      soundEngine.playSuccessChime();
      return;
    }

    const effectiveStdin = overrideStdin !== undefined ? overrideStdin : workspace.stdin;
    // If the program reads user-defined input and Run was triggered outside the Input tab
    // (i.e. not submitted via Enter/Run inside Input), auto-switch the pill to Input so
    // the user sees their program's prompt (e.g. "Enter your number: "), enters the value,
    // and automatically jumps to Output.
    if (
      !allowEmptyStdin &&
      overrideStdin === undefined &&
      stdinHint.needsInput &&
      (consoleTab !== 'input' || effectiveStdin.trim().length === 0)
    ) {
      setConsoleTab('input');
      setStdinPromptOpen(true);
      return;
    }
    setConsoleTab('output');
    setStdinPromptOpen(false);

    // Java can reference helper classes in sibling .java tabs (entryFile pins the active tab);
    // Python, C, C++, and JavaScript always execute ONLY the active file so other tabs never collide.
    const filesToRun =
      activeLangId === 'java'
        ? [
            activeFileObj,
            ...workspace.files.filter(
              (f) => f.name !== activeFileObj.name && languageIdForFile(f.name, activeLangId) === 'java'
            )
          ].map((f) => ({ name: f.name, content: f.content }))
        : [{ name: activeFileObj.name, content: activeFileObj.content }];

    const entryFile = activeFileObj.name;
    const mode = settingsRef.current.executionMode ?? 'auto';

    const runId = ++runSeqRef.current;
    if (runAbortRef.current) runAbortRef.current.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;

    if (runMorphTimerRef.current) {
      window.clearTimeout(runMorphTimerRef.current);
      runMorphTimerRef.current = null;
    }
    runningRef.current = true;
    setRunning(true);
    setRunMorphState('running');

    const isStale = () => runSeqRef.current !== runId || controller.signal.aborted;

    try {
      let res: RunResult | null = null;

      if (mode === 'local' || mode === 'auto') {
        try {
          let activeClient: CompanionClient | null = companion;
          if (!settingsRef.current.pairingToken) {
            activeClient = await attemptAutoPair();
          }
          if (isStale()) return;

          if (activeClient) {
            try {
              res = await activeClient.runCode(activeLangId, filesToRun, effectiveStdin, {
                entryFile,
                signal: controller.signal
              });
            } catch (err) {
              if (isStale()) return;
              if (err instanceof CompanionHttpError && err.status === 401) {
                const refreshed = await attemptAutoPair();
                if (isStale()) return;
                if (refreshed) {
                  res = await refreshed.runCode(activeLangId, filesToRun, effectiveStdin, {
                    entryFile,
                    signal: controller.signal
                  });
                }
              } else if (mode === 'local') {
                throw err;
              }
            }
          } else if (mode === 'local') {
            throw new Error(
              'Local Piston companion is offline. Switch Execution Engine to "Auto" in Settings or run start-yapncode.ps1.'
            );
          }
        } catch (localErr) {
          if (isStale()) return;
          if (mode === 'local') throw localErr;
        }
      }

      if (isStale()) return;

      if (!res) {
        res = await runInCloud(activeLangId, filesToRun, effectiveStdin, controller.signal);
      }

      if (isStale()) return;

      setRunResult(res);
      if (res.exitCode === 0 && !res.timedOut) {
        soundEngine.playSuccessChime();
      } else {
        soundEngine.playErrorThud();
      }
      const nextState: RunMorphState = !res.timedOut && res.exitCode === 0 ? 'success' : 'error';
      setRunMorphState(nextState);
      runMorphTimerRef.current = window.setTimeout(() => {
        if (runSeqRef.current === runId) setRunMorphState('idle');
      }, 1400);
    } catch (err) {
      if (isStale()) return;
      setErrorBanner(err instanceof Error ? err.message : 'Execution failed. Check your internet connection.');
      soundEngine.playErrorThud();
      setRunMorphState('error');
      runMorphTimerRef.current = window.setTimeout(() => {
        if (runSeqRef.current === runId) setRunMorphState('idle');
      }, 1400);
    } finally {
      if (runSeqRef.current === runId) {
        runningRef.current = false;
        runAbortRef.current = null;
        setRunning(false);
      }
    }
  }, [activeFileObj, activeLangId, attemptAutoPair, companion, consoleTab, stdinHint.needsInput, workspace]);

  // Launch in Google Antigravity IDE:
  // 1) If local Companion is running, sync file to disk and spawn Antigravity.exe directly (supports custom path in Settings)
  // 2) Otherwise fall back to top-level antigravity:// deep link so Chrome does not block it inside the YouTube iframe
  const handleOpenInAntigravity = async () => {
    soundEngine.playTick();
    setErrorBanner(null);

    // Also flush to connected local folder if active
    void writeSyncFolderFileDetailed(activeFileObj.name, activeFileObj.content).catch(() => {});

    const client = settingsRef.current.pairingToken
      ? companion
      : await attemptAutoPair(settingsRef.current);

    if (client) {
      try {
        await client
          .writeWorkspaceFile(
            workspace.videoId,
            activeFileObj.name,
            activeFileObj.content,
            activeFileObj.lastSyncedSha256,
            true
          )
          .catch(() => {});
        await client.openInAntigravity(
          workspace.videoId,
          activeFileObj.name,
          settingsRef.current.editorCommand || undefined
        );
        soundEngine.playSuccessChime();
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('.exe')) {
          setErrorBanner(`${msg} — Set your Antigravity.exe path in Settings (gear icon).`);
          soundEngine.playErrorThud();
          return;
        }
        // Companion unreachable -> fall through to deep-link
      }
    }

    const deepLink = buildAntigravityDeepLink(
      activeFileObj.name,
      LANGUAGES[activeLangId].label,
      activeFileObj.content
    );
    const opened = window.open(deepLink, '_blank');
    if (!opened) {
      const a = document.createElement('a');
      a.href = deepLink;
      a.target = '_top';
      a.click();
    }
  };

  const currentBookmark = useMemo(
    () =>
      workspace.bookmarks.find(
        (b) => b.fileName === activeFileObj.name && Math.abs(b.timestampSec - videoTimeSec) <= 3
      ) ?? null,
    [workspace.bookmarks, activeFileObj.name, videoTimeSec]
  );

  const handleBookmarkTimestamp = () => {
    sendToHost({ source: 'yapncode-panel', type: 'GET_VIDEO_STATE' });
    if (currentBookmark) {
      // Toggle off: remove existing bookmark at this timestamp & file
      soundEngine.playTick();
      setBookmarkJustSaved(false);
      const nextWs: VideoWorkspace = {
        ...workspace,
        bookmarks: workspace.bookmarks.filter((b) => b.id !== currentBookmark.id)
      };
      setWorkspace(nextWs);
      scheduleAutosave(nextWs);
      return;
    }

    soundEngine.playBookmarkSnap();
    setBookmarkJustSaved(true);
    window.setTimeout(() => setBookmarkJustSaved(false), 1200);
    const bm: CodeBookmark = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampSec: videoTimeSec,
      label: `${formatTimestamp(videoTimeSec)} · ${activeFileObj.name}`,
      fileName: activeFileObj.name,
      codeSnapshot: activeFileObj.content,
      createdAt: new Date().toISOString()
    };
    const nextWs: VideoWorkspace = {
      ...workspace,
      bookmarks: [bm, ...workspace.bookmarks]
    };
    setWorkspace(nextWs);
    scheduleAutosave(nextWs);
  };

  const handleDeleteBookmark = (id: string) => {
    soundEngine.playTick();
    let remaining = 0;
    setWorkspace((prev) => {
      const nextBookmarks = prev.bookmarks.filter((b) => b.id !== id);
      remaining = nextBookmarks.length;
      const nextWs: VideoWorkspace = {
        ...prev,
        bookmarks: nextBookmarks
      };
      scheduleAutosave(nextWs);
      return nextWs;
    });
    if (remaining === 0) {
      setShowBookmarks(false);
    }
  };

  const handleJumpBookmark = (bm: CodeBookmark) => {
    soundEngine.playTick();
    sendToHost({ source: 'yapncode-panel', type: 'VIDEO_CMD', action: 'seekTo', value: bm.timestampSec });
    setShowBookmarks(false);
  };

  const handleExportZip = async () => {
    soundEngine.playBookmarkSnap();
    await exportWorkspaceAsZip(workspace);
    setZipToast(true);
    window.setTimeout(() => setZipToast(false), 1800);
  };

  const handleStudyDeskChange = (next: StudyDeskState) => {
    setStudyDesk(next);
    void saveStudyDesk(next);
  };

  const handleLoadJavaStarter = (fileName: string, code: string) => {
    clearClassSyncTimer();
    cancelActiveRun(true);
    const prevLang = workspace.languageId;
    const savedByLang = {
      ...(workspace.filesByLanguage ?? {}),
      [prevLang]: { files: workspace.files, activeFile: workspace.activeFile }
    };
    const javaBaseFiles =
      prevLang === 'java'
        ? workspace.files
        : savedByLang.java?.files?.length
          ? savedByLang.java.files
          : LANGUAGES.java.defaultFiles.map((f) => ({ ...f }));
    const exists = javaBaseFiles.some((f) => f.name === fileName);
    const nextJavaFiles = exists
      ? javaBaseFiles.map((f) => (f.name === fileName ? { ...f, content: code } : f))
      : [...javaBaseFiles, { name: fileName, language: 'java', content: code }];
    const nextWs: VideoWorkspace = {
      ...workspace,
      languageId: 'java',
      files: nextJavaFiles,
      activeFile: fileName,
      filesByLanguage: {
        ...savedByLang,
        java: { files: nextJavaFiles, activeFile: fileName }
      }
    };
    setWorkspace(nextWs);
    setRunResult(null);
    setErrorBanner(null);
    scheduleAutosave(nextWs, fileName);
  };

  const handleInsertSnippet = (snippet: string) => {
    const nextContent = `${activeFileObj.content.trimEnd()}\n\n// Py -> Java Snippet:\n// ${snippet.replace(/\n/g, '\n// ')}\n`;
    handleCodeChange(nextContent);
  };

  const handleSaveSettings = async (next: YapNCodeSettings) => {
    settingsRef.current = next;
    setSettings(next);
    soundEngine.setEnabled(next.soundEnabled);
    soundEngine.setVolume(next.soundVolume ?? 0.75);
    await saveSettings(next);
  };

  const currentLang = LANGUAGES[activeLangId];

  const handleFetchDryRunTrace = useCallback(
    async (signal: AbortSignal): Promise<DryRunTrace> => {
      const lang = activeLangId;
      const source = activeFileObj.content;
      const stdinText = workspace.stdin;
      const mainClass = lang === 'java' && activeFileObj.name ? activeFileObj.name.replace(/\.java$/i, '') : undefined;

      const callTracer = async (client: CompanionClient) => {
        const res = await client.dryRunCode(lang, source, stdinText, { mainClass, signal });
        return mapCompanionDryRunTrace(res);
      };

      try {
        const trace = await callTracer(companion);
        if (trace.supported && (trace.steps.length > 0 || trace.stderr)) {
          return trace;
        }
        return runLocalBrowserDryRun(lang, source, stdinText);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (err instanceof CompanionHttpError && (err.status === 401 || err.status === 403)) {
          try {
            const paired = await attemptAutoPair();
            if (paired) {
              const trace = await callTracer(paired);
              if (trace.supported && (trace.steps.length > 0 || trace.stderr)) {
                return trace;
              }
            }
          } catch (retryErr) {
            if (retryErr instanceof DOMException && retryErr.name === 'AbortError') throw retryErr;
          }
        }
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        // Seamless Tier-2 zero-setup in-browser Dry Run fallback so Dry Run ALWAYS starts
        return runLocalBrowserDryRun(lang, source, stdinText);
      }
    },
    [activeLangId, activeFileObj.name, activeFileObj.content, workspace.stdin, companion, attemptAutoPair]
  );

  const languageDropdownOptions = useMemo<Array<DropdownOption<LanguageId>>>(
    () =>
      Object.values(LANGUAGES).map((lang) => ({
        value: lang.id,
        label: lang.label,
        iconUrl: getMaterialIconUrl(lang.iconKey)
      })),
    []
  );

  return (
    <div className="ca-shell" ref={panelShellRef}>
      {/* 1. Liquid Glass Header */}
      <header className="ca-header ca-glass-bar">
        <div className="ca-header-left">
          <span className="ca-brand">
            <img src={BRAND_ICONS.yapncode} alt="" className="ca-brand-logo" />
            <span>YapNCode</span>
          </span>

          {/* Custom Apple HIG Curved Liquid Glass Language Dropdown (Multi-Tab Friendly) */}
          <CustomDropdown
            value={activeLangId}
            options={languageDropdownOptions}
            onChange={handleLanguageChange}
            ariaLabel="Programming languages"
            title="Open or switch to a language tab (keeps other language tabs open)"
            variant="header"
            testId="header-lang-dropdown"
          />
        </div>

        <div className="ca-header-center">
          <FooterTimerWidget timer={focusTimer} />
        </div>

        <div className="ca-header-right">
          <button
            type="button"
            className={`ca-pill ca-pill-run ${running ? "ca-is-running" : ""}`} data-kl="blue"
            onClick={() => void handleRun()}
            disabled={running}
            title="Run code (Ctrl+Enter)"
          >
            <MorphRunIcon state={runMorphState} size={13} />
            <span>Run</span>
          </button>

          <button
            type="button"
            className="ca-pill"
            onClick={() => void handleOpenInAntigravity()}
            title="Open current code in Google Antigravity" data-kl="violet"
          >
            <img src={BRAND_ICONS.antigravity} alt="" className="ca-btn-logo" />
            <span className="ca-collapse-label">Open in Antigravity</span>
          </button>

          <button
            type="button"
            className="ca-pill ca-pill-icon"
            onClick={() => {
              soundEngine.playTick();
              setShowSettings(true);
            }}
            aria-label="Settings" data-micro="gear" data-kl="blue"
            title="Settings"
          >
            <IconSettings size={14} />
          </button>
        </div>
      </header>

      {/* 2. Multi-Language File Tabs Bar with Inline Rename + Material Icon Theme SVGs */}
      <nav
        className="ca-tabs-bar"
        ref={tabsBarRef}
        aria-label="Workspace files"
        onWheel={(e) => {
          const el = tabsBarRef.current;
          if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
          el.scrollLeft += e.deltaY;
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, input')) return;
          const el = tabsBarRef.current;
          if (!el) return;
          tabsDragRef.current = { dragging: true, startX: e.clientX, scrollLeft: el.scrollLeft, moved: false };
        }}
        onPointerMove={(e) => {
          const st = tabsDragRef.current;
          const el = tabsBarRef.current;
          if (!st.dragging || !el) return;
          const dx = e.clientX - st.startX;
          if (Math.abs(dx) > 4) st.moved = true;
          if (st.moved) el.scrollLeft = st.scrollLeft - dx;
        }}
        onPointerUp={() => {
          tabsDragRef.current.dragging = false;
        }}
        onPointerCancel={() => {
          tabsDragRef.current.dragging = false;
        }}
      >
        {workspace.files.map((file) => {
          const isActive = file.name === workspace.activeFile;
          const isRenaming = renamingFile === file.name;
          return (
            <div
              key={file.name}
              className={`ca-tab ${isActive ? 'active' : ''}`}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => !isRenaming && handleSelectTab(file.name)}
              onDoubleClick={() => handleStartRename(file.name)}
              onKeyDown={(e) => {
                if (!isRenaming && (e.key === 'Enter' || e.key === ' ')) {
                  handleSelectTab(file.name);
                }
              }}
              title="Double-click to rename file"
            >
              <img src={getMaterialIconUrl(iconKeyForFile(file.name))} alt="" className="ca-file-icon" />
              {isRenaming ? (
                <input
                  className="ca-tab-rename-input"
                  value={renameDraft}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={handleCommitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCommitRename();
                    if (e.key === 'Escape') setRenamingFile(null);
                  }}
                />
              ) : (
                <span>{file.name}</span>
              )}
              {isActive && !isRenaming && (
                <button
                  type="button"
                  className="ca-tab-edit"
                  aria-label={`Rename ${file.name}`}
                  title="Rename file"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleStartRename(file.name);
                  }}
                >
                  <IconPencil size={11} />
                </button>
              )}
              {workspace.files.length > 1 && !isRenaming && (
                <button
                  type="button"
                  className="ca-tab-close"
                  aria-label={`Close ${file.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseFile(file.name);
                  }}
                >
                  <IconClose size={11} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          className="ca-pill ca-pill-icon"
          style={{ height: 26, width: 26 }}
          onClick={handleAddFile}
          aria-label="New file" data-micro="plus" data-kl="mint"
          title="New file"
        >
          <IconPlus size={12} />
        </button>
      </nav>

      {/* 3 + 4. LeetCode-Style Dockable Main Split (Bottom Vertical or Right Horizontal) */}
      <div ref={mainSplitRef} className={`ca-main-split ca-main-split--${consoleDock}`}>
        {/* 3. Monaco Editor (#181818 Dark Modern) */}
        <EditorPane
          value={activeFileObj.content}
          language={monacoLanguageForFile(activeFileObj.name, currentLang.monacoLanguage)}
          fontSize={settings.fontSize}
          wordWrap={Boolean(settings.wordWrap)}
          minimapEnabled={settings.minimapEnabled}
          minimapAutohide={settings.minimapAutohide}
          cursorBlinking={settings.cursorBlinking}
          cursorSmoothCaretAnimation={settings.cursorSmoothCaretAnimation}
          dryRunHighlight={consoleTab === 'dryrun' ? dryRunHighlight : null}
          onChange={handleCodeChange}
          onRunShortcut={() => void handleRun()}
        />

        {/* Interactive Split Dragger (Up/Down when Bottom-docked, Left/Right when Right-docked) */}
        <div
          className={`ca-console-resizer ca-console-resizer--${consoleDock} ${resizingConsole ? 'active' : ''}`}
          role="separator"
          aria-orientation={consoleDock === 'bottom' ? 'horizontal' : 'vertical'}
          aria-label="Drag to resize editor and console"
          title={
            consoleDock === 'bottom'
              ? 'Drag up/down to resize Console (double-click to reset)'
              : 'Drag left/right to resize Console (double-click to reset)'
          }
          onDoubleClick={() => {
            soundEngine.playTick();
            if (consoleDock === 'bottom') {
              const resetPct = consoleTab === 'dryrun' ? 46 : 36;
              setConsoleHeightPct(resetPct);
              try { localStorage.setItem('yapncode:consoleHeightPct', String(resetPct)); } catch { /* ignore */ }
            } else {
              const resetPct = 46;
              setConsoleWidthPct(resetPct);
              try { localStorage.setItem('yapncode:consoleWidthPct', String(resetPct)); } catch { /* ignore */ }
            }
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            const splitEl = mainSplitRef.current ?? panelShellRef.current;
            if (!splitEl) return;
            setResizingConsole(true);
            const rect = splitEl.getBoundingClientRect();

            if (consoleDock === 'bottom') {
              const startY = e.clientY;
              const startPct = consoleHeightPct;
              const totalH = Math.max(260, rect.height);
              const onMove = (ev: PointerEvent) => {
                const dy = startY - ev.clientY;
                const nextPct = Math.round(Math.max(22, Math.min(74, startPct + (dy / totalH) * 100)));
                setConsoleHeightPct(nextPct);
              };
              const onUp = (ev: PointerEvent) => {
                setResizingConsole(false);
                const dy = startY - ev.clientY;
                const finalPct = Math.round(Math.max(22, Math.min(74, startPct + (dy / totalH) * 100)));
                try { localStorage.setItem('yapncode:consoleHeightPct', String(finalPct)); } catch { /* ignore */ }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            } else {
              const startX = e.clientX;
              const startPct = consoleWidthPct;
              const totalW = Math.max(280, rect.width);
              const onMove = (ev: PointerEvent) => {
                const dx = startX - ev.clientX;
                const nextPct = Math.round(Math.max(28, Math.min(68, startPct + (dx / totalW) * 100)));
                setConsoleWidthPct(nextPct);
              };
              const onUp = (ev: PointerEvent) => {
                setResizingConsole(false);
                const dx = startX - ev.clientX;
                const finalPct = Math.round(Math.max(28, Math.min(68, startPct + (dx / totalW) * 100)));
                try { localStorage.setItem('yapncode:consoleWidthPct', String(finalPct)); } catch { /* ignore */ }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }
          }}
        >
          <span className="ca-resizer-pill" aria-hidden="true" />
        </div>

        {/* 4. Dockable Output / Input / Dry Run Console */}
        <ConsolePane
          consoleDock={consoleDock}
          onStartDockDrag={handleStartDockDrag}
          consoleHeightPct={consoleDock === 'bottom' ? consoleHeightPct : consoleWidthPct}
          isConsoleExpanded={consoleDock === 'bottom' ? consoleHeightPct >= 58 : consoleWidthPct >= 58}
          onToggleExpandConsole={() => {
            if (consoleDock === 'bottom') {
              const next = consoleHeightPct >= 58 ? 38 : 66;
              setConsoleHeightPct(next);
              try { localStorage.setItem('yapncode:consoleHeightPct', String(next)); } catch { /* ignore */ }
            } else {
              const next = consoleWidthPct >= 58 ? 44 : 62;
              setConsoleWidthPct(next);
              try { localStorage.setItem('yapncode:consoleWidthPct', String(next)); } catch { /* ignore */ }
            }
          }}
        languageId={activeLangId}
        activeTab={consoleTab}
        onTabChange={(tab) => {
          soundEngine.playTick();
          setConsoleTab(tab);
        }}
        stdin={workspace.stdin}
        onStdinChange={(stdin) => {
          const next = { ...workspace, stdin };
          setWorkspace(next);
          scheduleAutosave(next);
        }}
        stdinHint={stdinHint}
        stdinPromptOpen={stdinPromptOpen}
        onRunWithStdin={(nextStdin) => {
          const next = { ...workspace, stdin: nextStdin };
          setWorkspace(next);
          scheduleAutosave(next);
          void handleRun(nextStdin, true);
        }}
        onRunEmptyAnyway={() => {
          void handleRun(workspace.stdin, true);
        }}
        onDismissStdinPrompt={() => setStdinPromptOpen(false)}
        onEditInputAndRerun={() => {
          setConsoleTab('input');
          setStdinPromptOpen(true);
        }}
        runResult={runResult}
        running={running}
        errorBanner={errorBanner}
        onActiveDryRunStepChange={setDryRunHighlight}
        files={workspace.files}
        activeFileName={activeFileObj.name}
        activeCode={activeFileObj.content}
        previewTrigger={previewTrigger}
        complexity={complexity}
        onFetchDryRunTrace={handleFetchDryRunTrace}
        />

        {dockDropTarget && (
          <div className={`ca-dock-dropzone ca-dock-dropzone--${dockDropTarget}`} aria-hidden="true">
            <span>{dockDropTarget === 'right' ? 'Drop to dock Console on Right' : 'Drop to dock Console at Bottom'}</span>
          </div>
        )}
      </div>

      {/* 5. Liquid Glass Footer (100% Hand-Drawn SVG Icons) */}
      <footer className="ca-footer ca-glass-bar">
        <div className="ca-footer-left">
          <button
            type="button"
            className="ca-pill"
            onClick={() => {
              soundEngine.playTick();
              setShowStudyDesk(true);
            }}
            title="Open Study Desk (68 DSA, NeetCode 150, Py -> Java, Placement Plan, To-Dos)" data-kl="amber"
          >
            <IconStudyBook size={14} />
            <span className="ca-collapse-label">Prep</span>
          </button>

          <button
            type="button"
            className={`ca-pill ${folderStatus.connected ? 'ca-pill-synced' : ''}`} data-kl="sky"
            onClick={() => {
              soundEngine.playTick();
              void refreshFolderSync();
              setShowFolderModal(true);
            }}
            title={
              folderStatus.connected
                ? `Synced with ${folderStatus.folderName} (click to pull files)`
                : 'Connect a local coding folder to pull & auto-save files'
            }
          >
            <MorphFolderIcon open={showFolderModal || folderStatus.connected} size={14} />
            <span className="ca-collapse-label">
              {folderStatus.connected ? folderStatus.folderName : 'Folder'}
            </span>
          </button>

          <button
            type="button"
            className={`ca-pill ${Boolean(currentBookmark) || bookmarkJustSaved ? 'ca-bookmarked' : ''}`}
            aria-pressed={Boolean(currentBookmark) || bookmarkJustSaved}
            onClick={handleBookmarkTimestamp}
            title={
              currentBookmark
                ? 'Click again to remove this bookmark'
                : 'Save current YouTube timestamp and code snapshot'
            }
            data-micro="bookmark"
            data-kl="rose"
          >
            <MorphBookmarkIcon bookmarked={Boolean(currentBookmark) || bookmarkJustSaved} size={14} />
            <span className="ca-collapse-label">{currentBookmark ? 'Bookmarked' : 'Bookmark'}</span>
          </button>

          {workspace.bookmarks.length > 0 && (
            <button
              type="button"
              className="ca-pill"
              onClick={() => {
                soundEngine.playTick();
                setShowBookmarks((v) => !v);
              }}
              title="View saved bookmarks"
            >
              {workspace.bookmarks.length}
            </button>
          )}

          <button
            type="button"
            className="ca-pill ca-pill-icon"
            onClick={() => {
              soundEngine.playTick();
              sendToHost({ source: 'yapncode-panel', type: 'VIDEO_CMD', action: 'seekBy', value: -5 });
            }}
            aria-label="Rewind YouTube 5 seconds (Alt+J)" data-micro="rewind" data-kl="cyan"
            title="Rewind YouTube 5s (Alt+J)"
          >
            <IconRewind5 size={15} />
          </button>

          <button
            type="button"
            className="ca-pill ca-pill-icon"
            onClick={() => {
              soundEngine.playTick();
              sendToHost({ source: 'yapncode-panel', type: 'VIDEO_CMD', action: 'togglePlay' });
            }}
            aria-label={videoPaused ? 'Play YouTube video (Alt+K)' : 'Pause YouTube video (Alt+K)'} data-kl="mint"
            title={videoPaused ? 'Play YouTube (Alt+K)' : 'Pause YouTube (Alt+K)'}
          >
            <MorphPlayPauseIcon playing={!videoPaused} size={14} />
          </button>
        </div>

        <div className="ca-footer-right">
          <button
            type="button"
            className={`ca-pill ${zipToast ? '' : 'ca-pill-icon'}`}
            onClick={() => void handleExportZip()}
            aria-label="Export workspace ZIP" data-micro="download" data-kl="purple"
            title="Export workspace files as ZIP"
          >
            {zipToast ? (
              <>
                <IconCheck size={12} />
                <span>ZIP</span>
              </>
            ) : (
              <IconDownloadZip size={14} />
            )}
          </button>

          {savedLabel === 'Reconnect Folder' ? (
            <button
              type="button"
              className="ca-saved-status ca-saved-status-btn"
              data-testid="saved-indicator"
              onClick={() => {
                soundEngine.playTick();
                void (async () => {
                  const granted = await requestSyncFolderPermission();
                  if (granted) {
                    const writeRes = await writeSyncFolderFileDetailed(activeFileObj.name, activeFileObj.content);
                    setSavedLabel(writeRes.ok ? 'Synced' : 'Saved');
                    await refreshFolderSync();
                  }
                })();
              }}
              title="Folder write permission expired for this browser session — click to reconnect"
            >
              <span className="ca-saved-dot warn" />
              <span>Reconnect Folder</span>
            </button>
          ) : (
            <span className="ca-saved-status" data-testid="saved-indicator" role="status" aria-live="polite">
              <span className="ca-saved-dot" />
              <span>{savedLabel}</span>
            </span>
          )}
        </div>
      </footer>

      {/* Local Folder Sync Modal (Pull & Auto-Save Local Folder) */}
      {showFolderModal && (
        <div className="ca-modal-backdrop" onClick={() => setShowFolderModal(false)}>
          <div className="ca-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ca-row" style={{ marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>Local Folder Sync</h2>
              <button
                type="button"
                className="ca-pill ca-pill-icon"
                onClick={() => setShowFolderModal(false)}
                aria-label="Close folder sync"
              >
                <IconClose size={12} />
              </button>
            </div>

            <div className="ca-pair-banner">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span className={`ca-folder-dot ${folderStatus.connected ? 'on' : ''}`} />
                {folderStatus.connected
                  ? `Synced: ${folderStatus.folderName} (auto-saving)`
                  : folderStatus.needsReconnect
                    ? `Reconnect "${folderStatus.folderName}" for this session`
                    : 'Target: Your local coding folder (zero-server native sync)'}
              </span>
              <button
                type="button"
                className="ca-pill ca-pill-run ca-mini-btn"
                onClick={() => {
                  soundEngine.playTick();
                  if (folderStatus.needsReconnect) {
                    void (async () => {
                      const granted = await requestSyncFolderPermission();
                      if (granted) {
                        const writeRes = await writeSyncFolderFileDetailed(activeFileObj.name, activeFileObj.content);
                        if (writeRes.ok) {
                          setSavedLabel('Synced');
                          setFolderSyncNote(`Saved ${activeFileObj.name} to ${writeRes.folderName ?? 'folder'}`);
                        }
                        await refreshFolderSync();
                      }
                    })();
                  } else {
                    openFolderSyncPicker();
                  }
                }}
              >
                {folderStatus.connected ? 'Change' : folderStatus.needsReconnect ? 'Reconnect' : 'Connect'}
              </button>
            </div>

            {folderSyncNote && (
              <div style={{ fontSize: 11.5, color: '#86efac', marginBottom: 8 }}>{folderSyncNote}</div>
            )}

            {folderStatus.connected ? (
              <>
                <div className="ca-row" style={{ marginBottom: 8, gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--ca-text-2)', flex: 1 }}>
                    Click any file to pull ({folderFiles.length} code files)
                  </span>
                  <button
                    type="button"
                    className="ca-pill ca-mini-btn"
                    onClick={() => {
                      soundEngine.playTick();
                      void (async () => {
                        const writeRes = await writeSyncFolderFileDetailed(activeFileObj.name, activeFileObj.content);
                        if (writeRes.ok) {
                          setSavedLabel('Synced');
                          setFolderSyncNote(`Saved ${activeFileObj.name} to ${writeRes.folderName ?? 'folder'}`);
                          await refreshFolderSync();
                        } else if (writeRes.reason === 'permission_needed') {
                          setSavedLabel('Reconnect Folder');
                          setFolderSyncNote('Write permission expired — click Reconnect.');
                        }
                      })();
                    }}
                  >
                    <span>Save {activeFileObj.name}</span>
                  </button>
                  <button
                    type="button"
                    className="ca-pill ca-mini-btn"
                    onClick={() => {
                      soundEngine.playTick();
                      void refreshFolderSync();
                    }}
                  >
                    <IconRefresh size={11} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className="ca-folder-list">
                  {folderFiles.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--ca-text-3)', padding: '8px 2px' }}>
                      No source files found yet. Editing any tab saves it here automatically.
                    </div>
                  ) : (
                    folderFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        className="ca-folder-item"
                        onClick={() => void handlePullDiskFile(f.name)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <img src={getMaterialIconUrl(iconKeyForFile(f.name))} alt="" className="ca-file-icon" />
                          <span>{f.name}</span>
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--ca-text-3)' }}>
                          {(f.size / 1024).toFixed(1)} KB
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="ca-cue-text" style={{ marginBottom: 14 }}>
                Click <strong>Connect</strong> and pick your local coding folder once (for example, <code>~/Coding</code> or <code>C:\Coding</code>). Every file you edit in YapNCode will auto-save straight to that folder, and you can pull existing files into tabs anytime.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Study Desk Drawer */}
      {showStudyDesk && (
        <StudyDeskDrawer
          state={studyDesk}
          timer={focusTimer}
          onChange={handleStudyDeskChange}
          onLoadStarter={handleLoadJavaStarter}
          onInsertSnippet={handleInsertSnippet}
          onClose={() => setShowStudyDesk(false)}
        />
      )}

      {/* Bookmarks Quick Popover (Gmail-style swipe-left to delete + Delete button) */}
      {showBookmarks && (
        <div className="ca-modal-backdrop" onClick={() => setShowBookmarks(false)}>
          <div className="ca-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ca-row" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Timestamp Bookmarks</h2>
              <span style={{ fontSize: 11, color: 'var(--ca-text-3)' }}>Swipe left to delete</span>
            </div>
            <div className="ca-bm-list">
              {workspace.bookmarks.map((bm) => (
                <SwipeableBookmarkRow
                  key={bm.id}
                  bm={bm}
                  onJump={handleJumpBookmark}
                  onDelete={handleDeleteBookmark}
                />
              ))}
            </div>
            <button type="button" className="ca-pill" onClick={() => setShowBookmarks(false)}>
              Close
            </button>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={(s) => void handleSaveSettings(s)}
          onAutoPair={async () => {
            const paired = await attemptAutoPair();
            return Boolean(paired);
          }}
          onResetLayout={() => {
            soundEngine.playTick();
            sendToHost({ source: 'yapncode-panel', type: 'RESET_LAYOUT' });
          }}
          onExportZip={() => void handleExportZip()}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Two-Way Disk Sync Conflict Modal */}
      {conflict && (
        <ConflictModal
          conflict={conflict}
          onKeepDisk={() => {
            soundEngine.playTick();
            setWorkspace((prev) => ({
              ...prev,
              files: prev.files.map((f) =>
                f.name === conflict.fileName
                  ? { ...f, content: conflict.diskContent, lastSyncedSha256: conflict.diskSha256 }
                  : f
              )
            }));
            setConflict(null);
            setSavedLabel('Saved');
          }}
          onOverwriteDisk={() => {
            soundEngine.playTick();
            void (async () => {
              try {
                const res = await companion.writeWorkspaceFile(
                  workspace.videoId,
                  conflict.fileName,
                  conflict.editorContent,
                  undefined,
                  true
                );
                setWorkspace((prev) => ({
                  ...prev,
                  files: prev.files.map((f) =>
                    f.name === conflict.fileName ? { ...f, lastSyncedSha256: res.sha256 } : f
                  )
                }));
                setConflict(null);
                setSavedLabel('Saved');
              } catch (err) {
                setErrorBanner(
                  err instanceof Error ? `Overwrite failed: ${err.message}` : 'Overwrite failed.'
                );
              }
            })();
          }}
          onCancel={() => setConflict(null)}
        />
      )}

      {/* Kiyotaka Ayanokoji Center-Screen Time's Up Overlay */}
      <KiyotakaTimeUpModal timer={focusTimer} />
    </div>
  );
};
