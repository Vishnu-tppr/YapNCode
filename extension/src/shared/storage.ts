import type {
  YapNCodeSettings,
  CursorBlinking,
  CursorSmoothCaretAnimation,
  EditorSettings,
  ExecutionMode,
  LanguageId,
  MinimapAutohide,
  StudyDeskState,
  VideoWorkspace
} from './types';
import { LANGUAGES } from './languages';

const SETTINGS_KEY = 'yapncode:settings';
const WORKSPACE_PREFIX = 'yapncode:ws:';
const STUDY_DESK_KEY = 'yapncode:studydesk:v1';

export const EDITOR_FONT_SIZE_MIN = 10;
export const EDITOR_FONT_SIZE_MAX = 28;

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  fontSize: 16,
  minimapEnabled: true,
  minimapAutohide: 'none',
  cursorBlinking: 'expand',
  cursorSmoothCaretAnimation: 'on'
};

export const DEFAULT_SETTINGS: YapNCodeSettings = {
  executionMode: 'auto',
  companionPort: 48123,
  pairingToken: '',
  editorCommand: '',
  soundEnabled: true,
  soundVolume: 0.75,
  autoSyncDisk: true,
  ...DEFAULT_EDITOR_SETTINGS
};

const VALID_EXEC_MODES = new Set<ExecutionMode>(['auto', 'cloud', 'local']);
const VALID_MINIMAP_AUTOHIDE = new Set<MinimapAutohide>(['none', 'mouseover', 'scroll']);
const VALID_CURSOR_BLINKING = new Set<CursorBlinking>(['blink', 'smooth', 'phase', 'expand', 'solid']);
const VALID_SMOOTH_CARET = new Set<CursorSmoothCaretAnimation>(['off', 'explicit', 'on']);

export function clampEditorFontSize(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_EDITOR_SETTINGS.fontSize;
  }
  const rounded = Math.round(raw);
  if (rounded < EDITOR_FONT_SIZE_MIN || rounded > EDITOR_FONT_SIZE_MAX) {
    return DEFAULT_EDITOR_SETTINGS.fontSize;
  }
  return rounded;
}

export function sanitizeSettings(raw: Partial<YapNCodeSettings> | undefined | null): YapNCodeSettings {
  const input = raw && typeof raw === 'object' ? raw : {};
  const executionMode: ExecutionMode =
    typeof input.executionMode === 'string' && VALID_EXEC_MODES.has(input.executionMode as ExecutionMode)
      ? (input.executionMode as ExecutionMode)
      : DEFAULT_SETTINGS.executionMode;

  const companionPort =
    typeof input.companionPort === 'number' && Number.isInteger(input.companionPort) && input.companionPort >= 1024 && input.companionPort <= 65535
      ? input.companionPort
      : DEFAULT_SETTINGS.companionPort;

  const soundVolume =
    typeof input.soundVolume === 'number' && Number.isFinite(input.soundVolume)
      ? Math.max(0, Math.min(1, input.soundVolume))
      : DEFAULT_SETTINGS.soundVolume;

  const minimapAutohide: MinimapAutohide =
    typeof input.minimapAutohide === 'string' && VALID_MINIMAP_AUTOHIDE.has(input.minimapAutohide as MinimapAutohide)
      ? (input.minimapAutohide as MinimapAutohide)
      : DEFAULT_EDITOR_SETTINGS.minimapAutohide;

  const cursorBlinking: CursorBlinking =
    typeof input.cursorBlinking === 'string' && VALID_CURSOR_BLINKING.has(input.cursorBlinking as CursorBlinking)
      ? (input.cursorBlinking as CursorBlinking)
      : DEFAULT_EDITOR_SETTINGS.cursorBlinking;

  const cursorSmoothCaretAnimation: CursorSmoothCaretAnimation =
    typeof input.cursorSmoothCaretAnimation === 'string' &&
    VALID_SMOOTH_CARET.has(input.cursorSmoothCaretAnimation as CursorSmoothCaretAnimation)
      ? (input.cursorSmoothCaretAnimation as CursorSmoothCaretAnimation)
      : DEFAULT_EDITOR_SETTINGS.cursorSmoothCaretAnimation;

  return {
    executionMode,
    companionPort,
    pairingToken: typeof input.pairingToken === 'string' ? input.pairingToken : DEFAULT_SETTINGS.pairingToken,
    editorCommand: typeof input.editorCommand === 'string' ? input.editorCommand : DEFAULT_SETTINGS.editorCommand,
    soundEnabled: typeof input.soundEnabled === 'boolean' ? input.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundVolume,
    autoSyncDisk: typeof input.autoSyncDisk === 'boolean' ? input.autoSyncDisk : DEFAULT_SETTINGS.autoSyncDisk,
    wordWrap: typeof input.wordWrap === 'boolean' ? input.wordWrap : false,
    fontSize: clampEditorFontSize(input.fontSize),
    minimapEnabled:
      typeof input.minimapEnabled === 'boolean' ? input.minimapEnabled : DEFAULT_EDITOR_SETTINGS.minimapEnabled,
    minimapAutohide,
    cursorBlinking,
    cursorSmoothCaretAnimation
  };
}

export const DEFAULT_STUDY_DESK: StudyDeskState = {
  dsa68Done: [],
  dsa68Rating: {},
  neetcodeDone: [],
  planDone: [],
  todos: [
    { id: 't1', text: 'Complete #62 (Java Scanner input) first', done: false, createdAt: '2026-12-25' },
    { id: 't2', text: 'Practice 10 Quant Qs: Speed-Distance-Time & Boats', done: false, createdAt: '2026-12-25' }
  ],
  mistakes: []
};

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function normalizeLanguageId(lang: unknown): LanguageId {
  return typeof lang === 'string' && lang in LANGUAGES ? (lang as LanguageId) : 'java';
}

function normalizeWorkspace(videoId: string, saved: Partial<VideoWorkspace>): VideoWorkspace | null {
  if (!saved || !Array.isArray(saved.files) || saved.files.length === 0) return null;
  const languageId = normalizeLanguageId(saved.languageId);
  const activeFile =
    typeof saved.activeFile === 'string' && saved.files.some((f) => f.name === saved.activeFile)
      ? saved.activeFile
      : saved.files[0].name;
  return {
    videoId: typeof saved.videoId === 'string' && saved.videoId ? saved.videoId : videoId,
    languageId,
    activeFile,
    files: saved.files,
    filesByLanguage: saved.filesByLanguage ?? {
      [languageId]: { files: saved.files, activeFile }
    },
    stdin: typeof saved.stdin === 'string' ? saved.stdin : '',
    bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
    updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : new Date().toISOString()
  };
}

export async function loadSettings(): Promise<YapNCodeSettings> {
  if (hasChromeStorage()) {
    try {
      const res = await chrome.storage.local.get(SETTINGS_KEY);
      return sanitizeSettings(res[SETTINGS_KEY] as Partial<YapNCodeSettings> | undefined);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw) as Partial<YapNCodeSettings>) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: YapNCodeSettings): Promise<boolean> {
  const safe = sanitizeSettings(settings);
  try {
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [SETTINGS_KEY]: safe });
      return true;
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function createDefaultWorkspace(videoId: string, languageId: LanguageId = 'java'): VideoWorkspace {
  const safeLang = normalizeLanguageId(languageId);
  const def = LANGUAGES[safeLang];
  const files = def.defaultFiles.map((f) => ({ ...f }));
  return {
    videoId,
    languageId: safeLang,
    activeFile: files[0].name,
    files,
    filesByLanguage: {
      [safeLang]: { files: files.map((f) => ({ ...f })), activeFile: files[0].name }
    },
    stdin: '',
    bookmarks: [],
    updatedAt: new Date().toISOString()
  };
}

export async function loadWorkspace(videoId: string): Promise<VideoWorkspace> {
  const key = `${WORKSPACE_PREFIX}${videoId}`;
  if (hasChromeStorage()) {
    try {
      const res = await chrome.storage.local.get(key);
      const normalized = normalizeWorkspace(videoId, res[key] as Partial<VideoWorkspace>);
      if (normalized) return normalized;
    } catch {
      // fallback to default
    }
    return createDefaultWorkspace(videoId, 'java');
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const normalized = normalizeWorkspace(videoId, JSON.parse(raw) as Partial<VideoWorkspace>);
      if (normalized) return normalized;
    }
  } catch {
    // fallback to default
  }
  return createDefaultWorkspace(videoId, 'java');
}

export async function saveWorkspace(ws: VideoWorkspace): Promise<boolean> {
  const key = `${WORKSPACE_PREFIX}${ws.videoId}`;
  const updated: VideoWorkspace = {
    ...ws,
    filesByLanguage: {
      ...(ws.filesByLanguage ?? {}),
      [ws.languageId]: { files: ws.files, activeFile: ws.activeFile }
    },
    updatedAt: new Date().toISOString()
  };
  try {
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [key]: updated });
      return true;
    }
    localStorage.setItem(key, JSON.stringify(updated));
    return true;
  } catch {
    return false;
  }
}

export async function loadStudyDesk(): Promise<StudyDeskState> {
  if (hasChromeStorage()) {
    try {
      const res = await chrome.storage.local.get(STUDY_DESK_KEY);
      const saved = res[STUDY_DESK_KEY] as Partial<StudyDeskState> | undefined;
      return saved ? { ...DEFAULT_STUDY_DESK, ...saved } : DEFAULT_STUDY_DESK;
    } catch {
      return DEFAULT_STUDY_DESK;
    }
  }
  try {
    const raw = localStorage.getItem(STUDY_DESK_KEY);
    return raw ? { ...DEFAULT_STUDY_DESK, ...(JSON.parse(raw) as Partial<StudyDeskState>) } : DEFAULT_STUDY_DESK;
  } catch {
    return DEFAULT_STUDY_DESK;
  }
}

export async function saveStudyDesk(state: StudyDeskState): Promise<boolean> {
  try {
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [STUDY_DESK_KEY]: state });
      return true;
    }
    localStorage.setItem(STUDY_DESK_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
