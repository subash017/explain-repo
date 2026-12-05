#!/usr/bin/env node
// A compact map of a repo for the agent, before it writes story.json.
//
//   node scan.mjs [--repo .] [--depth 2] [--symbols file1 file2 ...]
//
// Prints: languages, folder tree with file/line counts, manifests and their run
// commands, likely entry points, and a symbol index (classes/functions with line
// numbers) for the entry points, or for the files passed to --symbols.
// Zero dependencies. Uses `git ls-files` when available so ignored files are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const repo = path.resolve(opt('repo', '.'));
const depth = +opt('depth', 2);
const symIdx = argv.indexOf('--symbols');
const symFiles = symIdx >= 0 ? argv.slice(symIdx + 1).filter((a) => !a.startsWith('--')) : null;

const SKIP = /(^|\/)(node_modules|\.git|dist|build|out|target|vendor|\.venv|venv|__pycache__|\.next|\.cache|coverage|\.idea|\.vscode)(\/|$)/;
const BIN = /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|tar|bin|pt|pkl|npy|npz|onnx|woff2?|ttf|eot|mp[34]|mov|lock|min\.js|map)$/i;
const LANG = { py: 'Python', js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', rb: 'Ruby', php: 'PHP', cs: 'C#', cpp: 'C++', cc: 'C++', c: 'C', h: 'C/C++', swift: 'Swift', scala: 'Scala', ipynb: 'Notebook' };

let files;
try {
  files = execFileSync('git', ['-C', repo, 'ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
} catch {
  files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (SKIP.test(rel)) continue;
      if (e.isDirectory()) walk(rel); else files.push(rel);
    }
  })('');
}
files = files.filter((f) => !SKIP.test(f) && !f.startsWith('explain-repo/') && fs.existsSync(path.join(repo, f)));

const lines = (f) => { try { const s = fs.statSync(path.join(repo, f)); if (s.size > 2e6 || BIN.test(f)) return 0; return fs.readFileSync(path.join(repo, f), 'utf8').split('\n').length; } catch { return 0; } };
const info = files.map((f) => ({ f, ext: (f.split('.').pop() || '').toLowerCase(), n: lines(f) }));

// ---- languages
const byLang = {};
info.forEach(({ ext, n }) => { const l = LANG[ext]; if (l && n && ext !== 'ipynb') byLang[l] = (byLang[l] || 0) + n; });
const nb = info.filter(({ ext }) => ext === 'ipynb').length;
const total = Object.values(byLang).reduce((a, b) => a + b, 0) || 1;
console.log(`# ${path.basename(repo)} — ${files.length} files`);
console.log(`languages: ${Object.entries(byLang).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, n]) => `${l} ${Math.round((100 * n) / total)}%`).join(', ') || 'n/a'}${nb ? ` (+${nb} notebooks)` : ''}`);

// ---- tree
console.log(`\n## tree (depth ${depth}: files, lines)`);
const dirs = {};
info.forEach(({ f, n }) => {
  const parts = f.split('/');
  for (let d = 1; d <= Math.min(depth, parts.length - 1); d++) {
    const k = parts.slice(0, d).join('/') + '/';
    (dirs[k] ||= { files: 0, lines: 0 }); dirs[k].files++; dirs[k].lines += n;
  }
});
const top = info.filter(({ f }) => !f.includes('/')).map(({ f, n }) => `${f} (${n})`);
Object.keys(dirs).sort().forEach((k) => {
  const lvl = k.split('/').length - 2;
  console.log(`${'  '.repeat(lvl)}${k}  ${dirs[k].files} files, ${dirs[k].lines} lines`);
});
if (top.length) console.log(`(root) ${top.slice(0, 30).join(', ')}${top.length > 30 ? ', …' : ''}`);

// ---- manifests
console.log('\n## manifests');
const read = (f) => { try { return fs.readFileSync(path.join(repo, f), 'utf8'); } catch { return null; } };
const manifests = files.filter((f) => /(^|\/)(package\.json|pyproject\.toml|setup\.py|setup\.cfg|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|Makefile|Dockerfile|docker-compose\.ya?ml)$/.test(f) && f.split('/').length <= 3);
manifests.slice(0, 15).forEach((m) => {
  const s = read(m) || '';
  let extra = '';
  if (m.endsWith('package.json')) {
    try {
      const j = JSON.parse(s);
      extra = [j.name && `name=${j.name}`, j.main && `main=${j.main}`, j.bin && `bin=${JSON.stringify(j.bin)}`, j.scripts && `scripts: ${Object.entries(j.scripts).slice(0, 8).map(([k, v]) => `${k}="${v}"`).join('; ')}`].filter(Boolean).join(' | ');
    } catch {}
  } else if (m.endsWith('pyproject.toml')) {
    const sec = /\[project\.scripts\]([\s\S]*?)(\n\[|$)/.exec(s);
    extra = sec ? `scripts: ${sec[1].trim().split('\n').slice(0, 6).join('; ')}` : '';
  } else if (m.endsWith('Makefile')) {
    extra = `targets: ${[...s.matchAll(/^([a-zA-Z0-9_.-]+):(?!=)/gm)].map((x) => x[1]).slice(0, 12).join(', ')}`;
  } else if (m.endsWith('setup.py')) {
    const ep = /entry_points\s*=\s*([\s\S]{0,300})/.exec(s); extra = ep ? `entry_points: ${ep[1].split('\n').slice(0, 4).join(' ').trim()}` : '';
  }
  console.log(`- ${m}${extra ? `  →  ${extra}` : ''}`);
});
if (!manifests.length) console.log('(none found)');

// ---- entry points
const ENTRY_NAME = /(^|\/)(main|__main__|index|app|server|cli|manage|run|train|sample|cmd)\.(py|js|mjs|ts|tsx|go|rs|java|rb)$/;
const code = info.filter(({ ext }) => LANG[ext] && ext !== 'ipynb');
const entries = code.filter(({ f }) => {
  if (/(^|\/)(test|tests|__tests__|spec|examples?|docs?)\//.test(f)) return false;
  if (ENTRY_NAME.test(f)) return true;
  const s = read(f) || '';
  return /if __name__ == ['"]__main__['"]|^func main\(|^fn main\(|public static void main\(|require\.main === module|#!\/usr\/bin\/env/m.test(s.slice(0, 200000));
}).sort((a, b) => a.f.split('/').length - b.f.split('/').length || b.n - a.n).slice(0, 15);
console.log('\n## likely entry points');
entries.forEach(({ f, n }) => console.log(`- ${f} (${n} lines)`));
if (!entries.length) console.log('(none detected — check manifests and README)');

// ---- largest source files (where the logic usually lives)
console.log('\n## largest source files');
code.filter(({ f }) => !/(^|\/)(test|tests|__tests__|spec)\//.test(f)).sort((a, b) => b.n - a.n).slice(0, 12).forEach(({ f, n }) => console.log(`- ${f} (${n})`));

// ---- symbol index
const SYM = [
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/, /^\s*class\s+([A-Za-z_]\w*)/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:export\s+)?(?:abstract\s+)?(?:class|interface)\s+([A-Za-z_$][\w$]*)/, /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, /^\s*(?:pub\s+)?(?:struct|enum|trait|impl)\s+([A-Za-z_]\w*)/,
];
const targets = symFiles && symFiles.length ? symFiles : entries.slice(0, 5).map((e) => e.f);
console.log(`\n## symbols (${symFiles ? 'requested' : 'entry points'}) — file:line name`);
targets.forEach((f) => {
  const s = read(f);
  if (s == null) return console.log(`- ${f}: not found`);
  const out = [];
  s.split('\n').forEach((l, i) => { for (const re of SYM) { const m = re.exec(l); if (m) { out.push(`${i + 1} ${l.match(/^\s*/)[0].length ? '  ' : ''}${m[1]}`); break; } } });
  console.log(`### ${f}`);
  console.log(out.slice(0, 80).join('\n') || '(no symbols)');
  if (out.length > 80) console.log(`… ${out.length - 80} more`);
});
console.log('\nNext: read the entry points and trace one golden path. Use `--symbols <files>` for exact line numbers.');
