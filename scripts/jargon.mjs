// Plain-language check: finds developer jargon a non-coder would not know. Zero dependencies.

export const BANNED = [
  'function', 'class', 'method', 'API', 'endpoint', 'server', 'database', 'query', 'token', 'tensor',
  'deploy', 'deployment', 'repo', 'repository', 'commit', 'branch', 'library', 'framework', 'module',
  'script', 'variable', 'parameter', 'JSON', 'SDK', 'CLI', 'runtime', 'compile', 'backend', 'frontend',
  'async', 'decorator', 'gradient', 'embedding', 'regex',
];

// Whole-word forms of a banned word: plural, -s/-es, -ed, -ing (query -> queries, commit -> committing).
function forms(w) {
  w = w.toLowerCase();
  const out = new Set([w, `${w}s`, `${w}es`, `${w}ed`, `${w}d`, `${w}ing`]);
  if (w.endsWith('e')) out.add(`${w.slice(0, -1)}ing`);
  if (w.endsWith('y')) ['ies', 'ied', 'ying'].forEach((x) => out.add(w.slice(0, -1) + x));
  const last = w[w.length - 1];
  if (!/[aeiouy]/.test(last)) { out.add(`${w}${last}ed`); out.add(`${w}${last}ing`); }
  return [...out];
}
const BANNED_RE = new RegExp(`(?<![\\w])(?:${BANNED.flatMap(forms).sort((a, b) => b.length - a.length).join('|')})(?![\\w])`, 'gi');

// Code-like strings: snake_case, camelCase (inner capital), word.ext (1-5 letters).
const CODE_RE = /(?<![\w.])(?:[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+|[a-z]{2,}[A-Z][A-Za-z0-9]*|[\w-]+\.[A-Za-z]{1,5})(?![\w])/g;

const MASK = '\u0001';

function sentencesOf(text) {
  const masked = text.replace(/\b(e\.g|i\.e)\./gi, (m) => m.replace(/\./g, MASK));
  return masked.split(/(?<=[.!?])\s+/).map((s) => s.split(MASK).join('.'));
}

const explained = (s) => /\(/.test(s) || /—\s*(?:that is|which)\b/i.test(s);

export function findJargon(text) {
  const found = [];
  const seen = new Set();
  const add = (w) => { if (!seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); found.push(w); } };
  for (const sentence of sentencesOf(String(text || ''))) {
    const hits = [];
    let rest = sentence.replace(/\b(e\.g|i\.e)\./gi, (m) => ' '.repeat(m.length));
    rest = rest.replace(CODE_RE, (m, off) => {
      if (/[A-Za-z]/.test(m) && !/^\d/.test(m) && !/^\d+(\.\d+)+$/.test(m)) hits.push([off, m]);
      return ' '.repeat(m.length);
    });
    if (!explained(sentence)) {
      for (const m of rest.matchAll(BANNED_RE)) hits.push([m.index, m[0]]);
    }
    hits.sort((a, b) => a[0] - b[0]).forEach(([, w]) => add(w));
  }
  return found;
}
