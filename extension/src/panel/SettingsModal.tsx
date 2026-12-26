import React, { useEffect, useState } from 'react';
import type {
  YapNCodeSettings,
  CursorBlinking,
  CursorSmoothCaretAnimation,
  ExecutionMode,
  MinimapAutohide
} from '../shared/types';
import {
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN
} from '../shared/storage';
import { CustomDropdown, type DropdownOption } from './CustomDropdown';
import { soundEngine } from './soundEngine';

interface SettingsModalProps {
  settings: YapNCodeSettings;
  onSave: (next: YapNCodeSettings) => void;
  onAutoPair: () => Promise<boolean>;
  onResetLayout: () => void;
  onExportZip: () => void;
  onClose: () => void;
}

const EXEC_MODE_OPTIONS: Array<DropdownOption<ExecutionMode>> = [
  {
    value: 'auto',
    label: 'Auto (Local Piston + Cloud Fallback)',
    description: 'Uses local Piston when running; falls back to godbolt.org / wandbox.org when offline',
    isDefault: true
  },
  {
    value: 'cloud',
    label: 'Cloud Runner Only (godbolt.org / wandbox.org)',
    description: 'Sends code and stdin to godbolt.org (Java/Python/C/C++) or wandbox.org (JS)'
  },
  {
    value: 'local',
    label: 'Local Piston Companion Only (127.0.0.1)',
    description: 'Code never leaves your machine; requires Docker Piston + local companion'
  }
];

const MINIMAP_AUTOHIDE_OPTIONS: Array<DropdownOption<MinimapAutohide>> = [
  {
    value: 'none',
    label: 'none',
    description: 'The minimap is always visible.',
    isDefault: true
  },
  {
    value: 'mouseover',
    label: 'mouseover',
    description: 'The minimap is hidden when mouse is not over the minimap and shown when mouse is over the minimap.'
  },
  {
    value: 'scroll',
    label: 'scroll',
    description: 'The minimap is shown only while scrolling.'
  }
];

const CURSOR_BLINKING_OPTIONS: Array<DropdownOption<CursorBlinking>> = [
  {
    value: 'blink',
    label: 'blink',
    description: 'Standard blinking cursor.'
  },
  {
    value: 'smooth',
    label: 'smooth',
    description: 'Cursor fades smoothly in and out.'
  },
  {
    value: 'phase',
    label: 'phase',
    description: 'Cursor fades smoothly in and out with a softer pulse.'
  },
  {
    value: 'expand',
    label: 'expand',
    description: 'Cursor expands vertically from its center.',
    isDefault: true
  },
  {
    value: 'solid',
    label: 'solid',
    description: 'Cursor stays solid with no blinking.'
  }
];

const SMOOTH_CARET_OPTIONS: Array<DropdownOption<CursorSmoothCaretAnimation>> = [
  {
    value: 'off',
    label: 'off',
    description: 'Smooth caret animation is disabled.'
  },
  {
    value: 'explicit',
    label: 'explicit',
    description: 'Smooth caret animation is enabled only when the user moves the cursor with an explicit gesture.'
  },
  {
    value: 'on',
    label: 'on',
    description: 'Smooth caret animation is always enabled.',
    isDefault: true
  }
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onAutoPair,
  onResetLayout,
  onExportZip,
  onClose
}) => {
  const [draft, setDraft] = useState<YapNCodeSettings>(settings);
  const [fontSizeText, setFontSizeText] = useState<string>(String(settings.fontSize));
  const [pairStatus, setPairStatus] = useState<string>(
    settings.pairingToken ? 'Local companion paired' : 'Local companion offline — cloud fallback ready'
  );

  // Sync Escape key to close modal (CustomDropdown intercepts Escape in capture phase first!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyEditorPatch = (patch: Partial<YapNCodeSettings>) => {
    const next: YapNCodeSettings = { ...draft, ...patch };
    setDraft(next);
    if (typeof patch.fontSize === 'number') {
      setFontSizeText(String(patch.fontSize));
    }
    onSave(next);
  };

  const commitFontSize = (rawNum: number) => {
    if (!Number.isFinite(rawNum)) {
      setFontSizeText(String(draft.fontSize));
      return;
    }
    const clamped = Math.max(EDITOR_FONT_SIZE_MIN, Math.min(EDITOR_FONT_SIZE_MAX, Math.round(rawNum)));
    applyEditorPatch({ fontSize: clamped });
  };

  const handleReconnect = async () => {
    soundEngine.playTick();
    setPairStatus('Checking 127.0.0.1…');
    const ok = await onAutoPair();
    setPairStatus(ok ? 'Paired with local companion!' : 'Companion offline — using cloud fallback (godbolt.org / wandbox.org)');
  };

  const handleResetEditorSettings = () => {
    soundEngine.playTick();
    applyEditorPatch({ ...DEFAULT_EDITOR_SETTINGS });
  };

  return (
    <div
      className="ca-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div className="ca-modal ca-settings-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>

        <div className="ca-pair-banner">
          <span>{pairStatus}</span>
          <button type="button" className="ca-pill ca-btn-accent-cyan" onClick={() => void handleReconnect()}>
            Auto-Pair
          </button>
        </div>

        {/* Execution Engine Dropdown */}
        <div className="ca-field">
          <label id="ca-exec-mode-label">Execution Engine</label>
          <CustomDropdown
            value={draft.executionMode ?? 'auto'}
            options={EXEC_MODE_OPTIONS}
            onChange={(val) => setDraft({ ...draft, executionMode: val })}
            ariaLabel="Execution Engine"
            ariaLabelledBy="ca-exec-mode-label"
            variant="settings"
            testId="settings-exec-mode"
          />
        </div>

        <div className="ca-field">
          <label htmlFor="ca-editor-cmd">External Editor Executable (optional — default Antigravity)</label>
          <input
            id="ca-editor-cmd"
            className="ca-input"
            type="text"
            value={draft.editorCommand}
            onChange={(e) => setDraft({ ...draft, editorCommand: e.target.value })}
            placeholder="Uses antigravity:// deep link automatically"
          />
        </div>

        {/* Editor Section */}
        <div className="ca-settings-section" aria-label="Editor settings">
          <div className="ca-settings-section-head">
            <h3>Editor</h3>
            <button
              type="button"
              className="ca-pill ca-mini-btn ca-btn-accent-amber"
              data-testid="reset-editor-settings"
              onClick={handleResetEditorSettings}
            >
              Reset editor settings
            </button>
          </div>

          {/* 1. Editor: Font Size */}
          <div className="ca-editor-setting-row">
            <div className="ca-switch-copy">
              <label htmlFor="ca-editor-fontsize">Editor: Font Size</label>
              <span className="ca-switch-sub">Controls the font size in pixels.</span>
            </div>
            <div className="ca-stepper">
              <button
                type="button"
                className="ca-stepper-btn"
                aria-label="Decrease font size"
                disabled={draft.fontSize <= EDITOR_FONT_SIZE_MIN}
                onClick={() => {
                  soundEngine.playTick();
                  commitFontSize(draft.fontSize - 1);
                }}
              >
                −
              </button>
              <input
                id="ca-editor-fontsize"
                className="ca-stepper-input"
                type="number"
                inputMode="numeric"
                min={EDITOR_FONT_SIZE_MIN}
                max={EDITOR_FONT_SIZE_MAX}
                value={fontSizeText}
                data-testid="editor-font-size-input"
                onChange={(e) => {
                  const str = e.target.value;
                  setFontSizeText(str);
                  const parsed = Number(str);
                  if (str.trim() !== '' && Number.isFinite(parsed) && parsed >= EDITOR_FONT_SIZE_MIN && parsed <= EDITOR_FONT_SIZE_MAX) {
                    applyEditorPatch({ fontSize: Math.round(parsed) });
                  }
                }}
                onBlur={() => commitFontSize(Number(fontSizeText))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitFontSize(Number(fontSizeText));
                  }
                }}
              />
              <button
                type="button"
                className="ca-stepper-btn"
                aria-label="Increase font size"
                disabled={draft.fontSize >= EDITOR_FONT_SIZE_MAX}
                onClick={() => {
                  soundEngine.playTick();
                  commitFontSize(draft.fontSize + 1);
                }}
              >
                +
              </button>
            </div>
          </div>

          {/* 2. Minimap: Enabled */}
          <div className="ca-row ca-switch-row">
            <div className="ca-switch-copy">
              <label htmlFor="ca-minimap-enabled">Minimap: Enabled</label>
              <span className="ca-switch-sub">Controls whether the minimap is shown.</span>
            </div>
            <label className="ca-switch">
              <input
                id="ca-minimap-enabled"
                type="checkbox"
                role="switch"
                aria-checked={draft.minimapEnabled}
                checked={draft.minimapEnabled}
                data-testid="editor-minimap-enabled"
                onChange={(e) => {
                  const next = e.target.checked;
                  if (next) soundEngine.playToggleOn();
                  else soundEngine.playToggleOff();
                  applyEditorPatch({ minimapEnabled: next });
                }}
              />
              <span className="ca-switch-track" aria-hidden="true" />
            </label>
          </div>

          {/* 3. Minimap: Autohide */}
          <div className={`ca-field ca-editor-dropdown-field ${!draft.minimapEnabled ? 'is-disabled' : ''}`}>
            <label id="ca-minimap-autohide-label">Minimap: Autohide</label>
            <span className="ca-switch-sub">Controls whether the minimap is hidden automatically.</span>
            <CustomDropdown
              value={draft.minimapAutohide}
              options={MINIMAP_AUTOHIDE_OPTIONS}
              onChange={(val) => applyEditorPatch({ minimapAutohide: val })}
              ariaLabel="Minimap: Autohide"
              ariaLabelledBy="ca-minimap-autohide-label"
              disabled={!draft.minimapEnabled}
              variant="settings"
              showDescriptionFooter
              testId="editor-minimap-autohide"
            />
          </div>

          {/* 4. Editor: Cursor Blinking */}
          <div className="ca-field ca-editor-dropdown-field">
            <label id="ca-cursor-blinking-label">Editor: Cursor Blinking</label>
            <span className="ca-switch-sub">Control the cursor animation style.</span>
            <CustomDropdown
              value={draft.cursorBlinking}
              options={CURSOR_BLINKING_OPTIONS}
              onChange={(val) => applyEditorPatch({ cursorBlinking: val })}
              ariaLabel="Editor: Cursor Blinking"
              ariaLabelledBy="ca-cursor-blinking-label"
              variant="settings"
              showDescriptionFooter
              testId="editor-cursor-blinking"
            />
          </div>

          {/* 5. Editor: Cursor Smooth Caret Animation */}
          <div className="ca-field ca-editor-dropdown-field">
            <label id="ca-smooth-caret-label">Editor: Cursor Smooth Caret Animation</label>
            <span className="ca-switch-sub">Controls whether the smooth caret animation should be enabled.</span>
            <CustomDropdown
              value={draft.cursorSmoothCaretAnimation}
              options={SMOOTH_CARET_OPTIONS}
              onChange={(val) => applyEditorPatch({ cursorSmoothCaretAnimation: val })}
              ariaLabel="Editor: Cursor Smooth Caret Animation"
              ariaLabelledBy="ca-smooth-caret-label"
              variant="settings"
              showDescriptionFooter
              testId="editor-smooth-caret"
            />
          </div>

          {/* Word Wrap */}
          <div className="ca-row ca-switch-row" style={{ marginBottom: 0 }}>
            <div className="ca-switch-copy">
              <label htmlFor="ca-wordwrap">Word Wrap in Code Editor</label>
              <span className="ca-switch-sub">Off shows horizontal scrollbar for wide lines</span>
            </div>
            <label className="ca-switch">
              <input
                id="ca-wordwrap"
                type="checkbox"
                role="switch"
                aria-checked={Boolean(draft.wordWrap)}
                checked={Boolean(draft.wordWrap)}
                onChange={(e) => {
                  const next = e.target.checked;
                  if (next) soundEngine.playToggleOn();
                  else soundEngine.playToggleOff();
                  applyEditorPatch({ wordWrap: next });
                }}
              />
              <span className="ca-switch-track" aria-hidden="true" />
            </label>
          </div>
        </div>

        <div className="ca-row ca-switch-row">
          <div className="ca-switch-copy">
            <label htmlFor="ca-sound">Sound Effects</label>
            <span className="ca-switch-sub">
              {draft.soundEnabled ? 'Soft press, toggle, success, and error cues (unmuted)' : 'Muted — all UI sound effects off'}
            </span>
          </div>
          <label className="ca-switch">
            <input
              id="ca-sound"
              type="checkbox"
              role="switch"
              aria-label="Toggle sound effects mute"
              aria-checked={draft.soundEnabled}
              checked={draft.soundEnabled}
              onChange={(e) => {
                const next = e.target.checked;
                soundEngine.setEnabled(next);
                if (next) soundEngine.playToggleOn();
                setDraft({ ...draft, soundEnabled: next });
              }}
            />
            <span className="ca-switch-track" aria-hidden="true" />
          </label>
        </div>

        <div className="ca-row">
          <label htmlFor="ca-sound-volume">Sound Volume</label>
          <div className="ca-volume-row">
            <input
              id="ca-sound-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              className="ca-volume-slider"
              disabled={!draft.soundEnabled}
              aria-label="Sound effects volume"
              value={Math.round((draft.soundVolume ?? 0.75) * 100)}
              onChange={(e) => {
                const vol = Number(e.target.value) / 100;
                soundEngine.setVolume(vol);
                if (draft.soundEnabled && vol > 0) soundEngine.playTick();
                setDraft({ ...draft, soundVolume: vol });
              }}
            />
            <span className="ca-volume-val">{Math.round((draft.soundVolume ?? 0.75) * 100)}%</span>
          </div>
        </div>

        <div className="ca-row ca-switch-row">
          <div className="ca-switch-copy">
            <label htmlFor="ca-autosync">Two-Way Disk Sync (local companion)</label>
            <span className="ca-switch-sub">Direct Folder button also auto-saves on every edit</span>
          </div>
          <label className="ca-switch">
            <input
              id="ca-autosync"
              type="checkbox"
              role="switch"
              aria-checked={draft.autoSyncDisk}
              checked={draft.autoSyncDisk}
              onChange={(e) => {
                if (e.target.checked) soundEngine.playToggleOn();
                else soundEngine.playToggleOff();
                setDraft({ ...draft, autoSyncDisk: e.target.checked });
              }}
            />
            <span className="ca-switch-track" aria-hidden="true" />
          </label>
        </div>

        <div className="ca-row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" className="ca-pill ca-btn-accent-amber" onClick={onResetLayout}>
            Reset layout (55/45)
          </button>
          <button type="button" className="ca-pill ca-btn-accent-purple" onClick={onExportZip}>
            Export ZIP
          </button>
        </div>

        <div className="ca-row" style={{ marginTop: 16, marginBottom: 0 }}>
          <button type="button" className="ca-pill ca-btn-accent-rose" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ca-pill ca-pill-run"
            onClick={() => {
              soundEngine.playTick();
              onSave(draft);
              onClose();
            }}
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
