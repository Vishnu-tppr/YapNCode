import type { LanguageId, WorkspaceFile } from './types';

export interface LanguageDefinition {
  id: LanguageId;
  label: string;
  monacoLanguage: string;
  iconKey: string;
  defaultFiles: WorkspaceFile[];
}

export const JAVA_SAMPLE_CODE = `public class Main {
    public static void main(String[] args) {
        String s = "ITS SIMPLE";
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            System.out.println(c + " " + (int) c);
        }
    }
}
`;

export const LANGUAGES: Record<LanguageId, LanguageDefinition> = {
  java: {
    id: 'java',
    label: 'Java',
    monacoLanguage: 'java',
    iconKey: 'java',
    defaultFiles: [
      {
        name: 'Main.java',
        language: 'java',
        content: JAVA_SAMPLE_CODE
      }
    ]
  },
  python: {
    id: 'python',
    label: 'Python',
    monacoLanguage: 'python',
    iconKey: 'python',
    defaultFiles: [
      {
        name: 'main.py',
        language: 'python',
        content: `s = "ITS SIMPLE"\nfor ch in s:\n    print(ch, ord(ch))\n`
      }
    ]
  },
  c: {
    id: 'c',
    label: 'C',
    monacoLanguage: 'c',
    iconKey: 'c',
    defaultFiles: [
      {
        name: 'main.c',
        language: 'c',
        content: `#include <stdio.h>\n#include <string.h>\n\nint main(void) {\n    const char *s = "ITS SIMPLE";\n    for (size_t i = 0; i < strlen(s); i++) {\n        printf("%c %d\\n", s[i], (int)s[i]);\n    }\n    return 0;\n}\n`
      }
    ]
  },
  cpp: {
    id: 'cpp',
    label: 'C++',
    monacoLanguage: 'cpp',
    iconKey: 'cpp',
    defaultFiles: [
      {
        name: 'main.cpp',
        language: 'cpp',
        content: `#include <iostream>\n#include <string>\n\nint main() {\n    std::string s = "ITS SIMPLE";\n    for (char c : s) {\n        std::cout << c << " " << static_cast<int>(c) << "\\n";\n    }\n    return 0;\n}\n`
      }
    ]
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript',
    monacoLanguage: 'javascript',
    iconKey: 'javascript',
    defaultFiles: [
      {
        name: 'main.js',
        language: 'javascript',
        content: `const s = "ITS SIMPLE";\nfor (const c of s) {\n  console.log(c, c.charCodeAt(0));\n}\n`
      }
    ]
  },
  web: {
    id: 'web',
    label: 'HTML/CSS/JS',
    monacoLanguage: 'html',
    iconKey: 'html',
    defaultFiles: [
      {
        name: 'index.html',
        language: 'html',
        content: `<main class="card">\n  <h1>YapNCode Preview</h1>\n  <p id="status">Ready to build.</p>\n  <button id="btn">Click me</button>\n</main>\n`
      },
      {
        name: 'styles.css',
        language: 'css',
        content: `body {\n  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;\n  background: #181818;\n  color: #e5e5e7;\n  display: grid;\n  place-items: center;\n  min-height: 100vh;\n  margin: 0;\n}\n.card {\n  background: #1f1f1f;\n  border: 1px solid rgba(255,255,255,0.12);\n  border-radius: 16px;\n  padding: 24px;\n  text-align: center;\n}\nbutton {\n  background: #22c55e;\n  color: #0a0a0a;\n  border: none;\n  border-radius: 9999px;\n  padding: 8px 18px;\n  font-weight: 600;\n  cursor: pointer;\n}\n`
      },
      {
        name: 'script.js',
        language: 'javascript',
        content: `let count = 0;\ndocument.getElementById('btn').addEventListener('click', () => {\n  count += 1;\n  document.getElementById('status').textContent = \`Clicked \${count} time(s)\`;\n});\n`
      }
    ]
  }
};

export function languageIdForFile(fileName: string, fallback: LanguageId = 'java'): LanguageId {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.cpp') || lower.endsWith('.hpp') || lower.endsWith('.cc')) return 'cpp';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.html') || lower.endsWith('.css')) return 'web';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
    return fallback === 'web' || lower === 'script.js' ? 'web' : 'javascript';
  }
  return fallback;
}

export function iconKeyForFile(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.cpp') || lower.endsWith('.hpp') || lower.endsWith('.cc')) return 'cpp';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  return 'document';
}

export function monacoLanguageForFile(fileName: string, fallback: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.cpp') || lower.endsWith('.hpp') || lower.endsWith('.cc')) return 'cpp';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.txt')) return 'plaintext';
  return fallback;
}
