export type LanguageId = 'java' | 'python' | 'c' | 'cpp' | 'javascript' | 'web';

export type ExecutionMode = 'auto' | 'cloud' | 'local';

export type MinimapAutohide = 'none' | 'mouseover' | 'scroll';
export type CursorBlinking = 'blink' | 'smooth' | 'phase' | 'expand' | 'solid';
export type CursorSmoothCaretAnimation = 'off' | 'explicit' | 'on';

export interface WorkspaceFile {
  name: string;
  content: string;
  language: string;
  lastSyncedSha256?: string;
}

export interface LanguageBuffer {
  files: WorkspaceFile[];
  activeFile: string;
}

export interface CodeBookmark {
  id: string;
  timestampSec: number;
  label: string;
  fileName: string;
  codeSnapshot: string;
  createdAt: string;
}

export interface VideoWorkspace {
  videoId: string;
  languageId: LanguageId;
  activeFile: string;
  files: WorkspaceFile[];
  filesByLanguage?: Partial<Record<LanguageId, LanguageBuffer>>;
  stdin: string;
  bookmarks: CodeBookmark[];
  updatedAt: string;
}

export type ConfidenceRating = 'Again' | 'Hard' | 'Good' | 'Easy';

export interface StudyTodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface MistakeLogItem {
  id: string;
  topic: string;
  note: string;
  createdAt: string;
}

export interface StudyDeskState {
  dsa68Done: number[];
  dsa68Rating: Record<number, ConfidenceRating>;
  neetcodeDone: number[];
  planDone: string[];
  todos: StudyTodoItem[];
  mistakes: MistakeLogItem[];
}

export interface EditorSettings {
  fontSize: number;
  minimapEnabled: boolean;
  minimapAutohide: MinimapAutohide;
  cursorBlinking: CursorBlinking;
  cursorSmoothCaretAnimation: CursorSmoothCaretAnimation;
}

export interface YapNCodeSettings extends EditorSettings {
  executionMode: ExecutionMode;
  companionPort: number;
  pairingToken: string;
  editorCommand: string;
  soundEnabled: boolean;
  soundVolume?: number;
  autoSyncDisk: boolean;
  wordWrap?: boolean;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  runtimeMs: number;
}

export interface SyncConflict {
  fileName: string;
  editorContent: string;
  diskContent: string;
  diskSha256: string;
}

export type ParentToPanelMessage =
  | { source: 'yapncode-host'; type: 'VIDEO_CHANGED'; videoId: string; title: string }
  | { source: 'yapncode-host'; type: 'VIDEO_STATE'; currentTime: number; paused: boolean; title: string }
  | { source: 'yapncode-host'; type: 'LAYOUT_MODE'; stacked: boolean; panelWidthPx: number };

export type PanelToParentMessage =
  | { source: 'yapncode-panel'; type: 'PANEL_READY' }
  | { source: 'yapncode-panel'; type: 'VIDEO_CMD'; action: 'togglePlay' | 'seekBy' | 'seekTo'; value?: number }
  | { source: 'yapncode-panel'; type: 'GET_VIDEO_STATE' }
  | { source: 'yapncode-panel'; type: 'RESET_LAYOUT' }
  | { source: 'yapncode-panel'; type: 'HIDE_PANEL' };
