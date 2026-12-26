import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_SETTINGS,
  clampEditorFontSize,
  sanitizeSettings
} from '../extension/src/shared/storage';

describe('Editor Settings Sanitization & Persistence Defaults', () => {
  it('uses the expected VS Code defaults when storage is empty or missing fields', () => {
    const sanitized = sanitizeSettings(undefined);
    expect(sanitized.fontSize).toBe(16);
    expect(sanitized.minimapEnabled).toBe(true);
    expect(sanitized.minimapAutohide).toBe('none');
    expect(sanitized.cursorBlinking).toBe('expand');
    expect(sanitized.cursorSmoothCaretAnimation).toBe('on');
    expect(DEFAULT_EDITOR_SETTINGS).toEqual({
      fontSize: 16,
      minimapEnabled: true,
      minimapAutohide: 'none',
      cursorBlinking: 'expand',
      cursorSmoothCaretAnimation: 'on'
    });
  });

  it('preserves an existing saved fontSize without overwriting it with the default', () => {
    const existing = sanitizeSettings({ fontSize: 14 });
    expect(existing.fontSize).toBe(14);
    const large = sanitizeSettings({ fontSize: 22 });
    expect(large.fontSize).toBe(22);
  });

  it('falls back to default for out-of-range, NaN, or non-numeric fontSize values', () => {
    expect(clampEditorFontSize(6)).toBe(DEFAULT_SETTINGS.fontSize);
    expect(clampEditorFontSize(40)).toBe(DEFAULT_SETTINGS.fontSize);
    expect(clampEditorFontSize(10)).toBe(10);
    expect(clampEditorFontSize(28)).toBe(28);
    expect(clampEditorFontSize(17.6)).toBe(18);
    expect(clampEditorFontSize(Number.NaN)).toBe(DEFAULT_SETTINGS.fontSize);
    expect(clampEditorFontSize('bad')).toBe(DEFAULT_SETTINGS.fontSize);
  });

  it('falls back to defaults for invalid enum values while keeping valid ones', () => {
    const sanitized = sanitizeSettings({
      fontSize: 19,
      minimapEnabled: 'yes' as unknown as boolean,
      minimapAutohide: 'invalid' as unknown as 'none',
      cursorBlinking: 'rainbow' as unknown as 'expand',
      cursorSmoothCaretAnimation: 'sometimes' as unknown as 'on'
    });
    expect(sanitized.fontSize).toBe(19);
    expect(sanitized.minimapEnabled).toBe(true);
    expect(sanitized.minimapAutohide).toBe('none');
    expect(sanitized.cursorBlinking).toBe('expand');
    expect(sanitized.cursorSmoothCaretAnimation).toBe('on');

    const valid = sanitizeSettings({
      fontSize: 12,
      minimapEnabled: false,
      minimapAutohide: 'scroll',
      cursorBlinking: 'solid',
      cursorSmoothCaretAnimation: 'explicit'
    });
    expect(valid.fontSize).toBe(12);
    expect(valid.minimapEnabled).toBe(false);
    expect(valid.minimapAutohide).toBe('scroll');
    expect(valid.cursorBlinking).toBe('solid');
    expect(valid.cursorSmoothCaretAnimation).toBe('explicit');
  });
});
