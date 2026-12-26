import type * as monaco from 'monaco-editor';

export const YAPNCODE_THEME_NAME = 'yapncode-dark-modern';

function themeRule(
  ruleToken: string,
  foreground: string,
  fontStyle?: string
): monaco.editor.ITokenThemeRule {
  return fontStyle
    ? { token: ruleToken, foreground, fontStyle }
    : { token: ruleToken, foreground };
}

export function registerDarkModernTheme(monacoApi: typeof monaco): void {
  monacoApi.editor.defineTheme(YAPNCODE_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      themeRule('comment', '6A9955', 'italic'),
      themeRule('keyword', '569CD6'),
      themeRule('keyword.control', 'C586C0'),
      themeRule('storage', '569CD6'),
      themeRule('type', '4EC9B0'),
      themeRule('type.identifier', '4EC9B0'),
      themeRule('class', '4EC9B0'),
      themeRule('string', 'CE9178'),
      themeRule('number', 'B5CEA8'),
      themeRule('delimiter', 'D4D4D4'),
      themeRule('identifier', '9CDCFE'),
      themeRule('function', 'DCDCAA'),
      themeRule('operator', 'D4D4D4')
    ],
    colors: {
      'editor.background': '#181818',
      'editor.foreground': '#CCCCCC',
      'editorLineNumber.foreground': '#6E7681',
      'editorLineNumber.activeForeground': '#CCCCCC',
      'editor.lineHighlightBackground': '#222224',
      'editor.selectionBackground': '#264F78',
      'editorCursor.foreground': '#22C55E',
      'editorWidget.background': '#1F1F1F',
      'editorWidget.border': '#2B2B2B'
    }
  });
}
