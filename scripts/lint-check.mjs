import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const scanDirs = ['extension/src', 'companion/src'];
const forbiddenPatterns = [
  { name: 'remote CDN script/import', regex: /https?:\/\/(unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)/i },
  { name: 'unsafe shell: true', regex: /shell\s*:\s*true/ },
  { name: 'wildcard CORS header', regex: /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*['"]/ },
  { name: '0.0.0.0 bind in companion', regex: /\.listen\([^)]*['"]0\.0\.0\.0['"]/ },
  { name: 'eval() call', regex: /\beval\s*\(/ }
];

let issues = 0;

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|tsx|js|mjs|css|html)$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        for (const p of forbiddenPatterns) {
          if (p.regex.test(line)) {
            console.error(`LINT FAIL [${p.name}] ${path.relative(repoRoot, full)}:${idx + 1}`);
            issues++;
          }
        }
      });
    }
  }
}

for (const d of scanDirs) {
  walk(path.join(repoRoot, d));
}

if (issues > 0) {
  console.error(`Found ${issues} lint/security violation(s).`);
  process.exit(1);
}
console.log('Lint & static security hygiene check passed (0 issues).');
