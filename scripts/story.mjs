// Shared: load + validate a story.json against a repo on disk. Zero dependencies.
import fs from 'node:fs';
import path from 'node:path';

export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else { args[key] = next; i++; }
    } else args._.push(a);
  }
  return args;
}

export function loadStory(storyPath) {
  const raw = fs.readFileSync(storyPath, 'utf8');
  try { return JSON.parse(raw); }
  catch (e) { throw new Error(`${storyPath} is not valid JSON: ${e.message}`); }
}

const fileCache = new Map();
export function readLines(repoDir, file) {
  const abs = path.resolve(repoDir, file);
  if (!abs.startsWith(path.resolve(repoDir))) throw new Error(`path escapes repo: ${file}`);
  if (!fileCache.has(abs)) fileCache.set(abs, fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').split('\n'));
  return fileCache.get(abs);
}

const words = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;
const ID = /^[a-z0-9_-]+$/i;

export function validateStory(story, repoDir) {
  const errors = [];
  const warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
  const exists = (p) => {
    const abs = path.resolve(repoDir, p);
    return abs.startsWith(path.resolve(repoDir)) && fs.existsSync(abs);
  };

  if (!story || typeof story !== 'object') return { errors: ['story: not an object'], warnings };
  if (!story.repo?.name) err('repo.name', 'required');
  if (!story.repo?.tagline) err('repo.tagline', 'required');

  const comps = Array.isArray(story.components) ? story.components : [];
  const edges = Array.isArray(story.edges) ? story.edges : [];
  const scenes = Array.isArray(story.scenes) ? story.scenes : [];
  if (!comps.length) err('components', 'at least one component required');
  if (comps.length > 10) warn('components', `${comps.length} components — maps over 8 get crowded`);
  if (scenes.length < 3) err('scenes', 'at least 3 scenes required');

  const compIds = new Set();
  comps.forEach((c, i) => {
    const w = `components[${i}]${c?.id ? ` (${c.id})` : ''}`;
    if (!c.id || !ID.test(c.id)) err(w, 'id required, letters/digits/_/- only');
    else if (compIds.has(c.id)) err(w, 'duplicate id');
    else compIds.add(c.id);
    if (!c.label) err(w, 'label required');
    else if (c.label.length > 18) warn(w, `label "${c.label}" > 18 chars may overflow its box`);
    if (c.kind && !['entry', 'core', 'data', 'io', 'config', 'external'].includes(c.kind)) warn(w, `unknown kind "${c.kind}"`);
    const files = Array.isArray(c.files) ? c.files : [];
    if (!files.length && c.kind !== 'external') err(w, 'files: at least one real path required (or kind "external")');
    files.forEach((f) => { if (!exists(f)) err(w, `file not found: ${f}`); });
  });

  const edgeIds = new Set();
  edges.forEach((e, i) => {
    const w = `edges[${i}]${e?.id ? ` (${e.id})` : ''}`;
    if (!e.id || !ID.test(e.id)) err(w, 'id required');
    else if (edgeIds.has(e.id)) err(w, 'duplicate id');
    else edgeIds.add(e.id);
    if (!compIds.has(e.from)) err(w, `unknown from "${e.from}"`);
    if (!compIds.has(e.to)) err(w, `unknown to "${e.to}"`);
  });

  const sceneIds = new Set();
  scenes.forEach((s, i) => {
    const w = `scenes[${i}]${s?.id ? ` (${s.id})` : ''}`;
    if (!s.id || !ID.test(s.id)) err(w, 'id required');
    else if (sceneIds.has(s.id)) err(w, 'duplicate id');
    else sceneIds.add(s.id);
    if (!s.title) err(w, 'title required');
    else if (s.title.length > 50) warn(w, 'title > 50 chars');
    const n = words(s.narration);
    if (n < 15) err(w, `narration too short (${n} words, min 15)`);
    if (n > 140) err(w, `narration too long (${n} words, max 140) — split the scene`);
    if (/[`*#]|\]\(/.test(s.narration || '')) warn(w, 'narration contains markdown/code symbols — it is read aloud');
    (s.focus || []).forEach((id) => { if (!compIds.has(id)) err(w, `focus: unknown component "${id}"`); });
    (s.flow || []).forEach((id) => { if (!edgeIds.has(id)) err(w, `flow: unknown edge "${id}"`); });
    const code = s.code || [];
    if (code.length > 2) warn(w, `${code.length} code refs — 1–2 reads best`);
    code.forEach((c, j) => {
      const cw = `${w}.code[${j}]`;
      if (!c.file) return err(cw, 'file required');
      if (!exists(c.file)) return err(cw, `file not found: ${c.file}`);
      let lines;
      try { lines = readLines(repoDir, c.file); } catch (e) { return err(cw, e.message); }
      const [a, b] = c.lines || [];
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) return err(cw, 'lines must be [start, end], 1-based, start <= end');
      if (b > lines.length) return err(cw, `lines ${a}-${b} past end of file (${lines.length} lines)`);
      if (b - a + 1 > 30) err(cw, `range is ${b - a + 1} lines (max 30) — point at what matters`);
      if (!c.anchor) return err(cw, 'anchor required: verbatim text from inside the range');
      const slice = lines.slice(a - 1, b).join('\n');
      if (!slice.includes(c.anchor)) {
        const all = lines.join('\n');
        let hint = '';
        if (all.includes(c.anchor)) {
          const at = lines.findIndex((l) => l.includes(c.anchor.split('\n')[0]));
          hint = at >= 0 ? ` (found at line ${at + 1} — fix the range)` : ' (found elsewhere in file — fix the range)';
        } else hint = ' (not in file at all)';
        err(cw, `anchor "${c.anchor}" not in ${c.file}:${a}-${b}${hint}`);
      }
    });
  });

  (story.start_here || []).forEach((h, i) => {
    if (h.file && !exists(h.file)) err(`start_here[${i}]`, `file not found: ${h.file}`);
  });

  const total = scenes.reduce((t, s) => t + words(s.narration), 0);
  const mins = total / 150;
  if (mins > 8) warn('scenes', `~${mins.toFixed(1)} min of narration — aim for 3–6`);

  return { errors, warnings, stats: { scenes: scenes.length, components: comps.length, words: total, minutes: +mins.toFixed(1) } };
}
