// Shared: load + validate a story.json against a repo on disk. Zero dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { findJargon } from './jargon.mjs';
import { partKey } from './timeline.mjs';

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

export const SCENE_KINDS = ['what', 'parts', 'example', 'relies_on', 'recap'];
export const LIMITS = { sceneMin: 20, sceneMax: 50, totalMax: 280, title: 40, label: 16, plain: 80, scenesMin: 5, scenesMax: 9, maxSeconds: 135 };

export function validateStory(story, repoDir) {
  const errors = [];
  const warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
  const exists = (p) => {
    const abs = path.resolve(repoDir, p);
    return abs.startsWith(path.resolve(repoDir)) && fs.existsSync(abs);
  };
  const jargon = (where, text) => {
    for (const w of findJargon(text)) err(where, `jargon "${w}" — explain it in the same sentence or say it plainly`);
  };
  const emptyStats = { scenes: 0, components: 0, words: 0, seconds: 0 };

  if (!story || typeof story !== 'object') return { errors: ['story: not an object'], warnings, stats: emptyStats };
  if (!story.repo?.name) err('repo.name', 'required');
  if (!story.repo?.tagline) err('repo.tagline', 'required');
  jargon('repo.tagline', story.repo?.tagline);
  if ('start_here' in story) err('start_here', 'no longer supported — tours are for non-coders');

  // One evidence reference: the hidden proof that a claim matches real code.
  const checkEvidence = (where, c) => {
    if (!c || !c.file) return err(where, 'file required');
    if (!exists(c.file)) return err(where, `file not found: ${c.file}`);
    let lines;
    try { lines = readLines(repoDir, c.file); } catch (e) { return err(where, e.message); }
    const [a, b] = c.lines || [];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) return err(where, 'lines must be [start, end], 1-based, start <= end');
    if (b > lines.length) return err(where, `lines ${a}-${b} past end of file (${lines.length} lines)`);
    if (b - a + 1 > 30) err(where, `range is ${b - a + 1} lines (max 30) — point at what matters`);
    if (!c.anchor) return err(where, 'anchor required: verbatim text from inside the range');
    const slice = lines.slice(a - 1, b).join('\n');
    if (!slice.includes(c.anchor)) {
      const all = lines.join('\n');
      let hint = '';
      if (all.includes(c.anchor)) {
        const at = lines.findIndex((l) => l.includes(c.anchor.split('\n')[0]));
        hint = at >= 0 ? ` (found at line ${at + 1} — fix the range)` : ' (found elsewhere in file — fix the range)';
      } else hint = ' (not in file at all)';
      err(where, `anchor "${c.anchor}" not in ${c.file}:${a}-${b}${hint}`);
    }
  };
  const checkEvidenceList = (w, list) => {
    if (!Array.isArray(list) || !list.length) return err(w, 'evidence: at least one reference required');
    if (list.length > 2) warn(w, `${list.length} evidence refs — 1–2 is enough`);
    list.forEach((c, j) => checkEvidence(`${w}.evidence[${j}]`, c));
  };

  const comps = Array.isArray(story.components) ? story.components : [];
  const edges = Array.isArray(story.edges) ? story.edges : [];
  const scenes = Array.isArray(story.scenes) ? story.scenes : [];
  const relies = Array.isArray(story.relies_on) ? story.relies_on : [];
  if (!comps.length) err('components', 'at least one component required');
  if (comps.length > 8) warn('components', `${comps.length} components — maps over 8 get crowded`);
  if (scenes.length < LIMITS.scenesMin) err('scenes', `at least ${LIMITS.scenesMin} scenes required`);
  if (scenes.length > LIMITS.scenesMax) err('scenes', `at most ${LIMITS.scenesMax} scenes allowed`);
  if (!relies.length) err('relies_on', 'at least one required — what the product depends on');

  const compIds = new Set();
  comps.forEach((c, i) => {
    const w = `components[${i}]${c?.id ? ` (${c.id})` : ''}`;
    if (!c.id || !ID.test(c.id)) err(w, 'id required, letters/digits/_/- only');
    else if (compIds.has(c.id)) err(w, 'duplicate id');
    else compIds.add(c.id);
    if (!c.label) err(w, 'label required');
    else if (c.label.length > LIMITS.label) err(w, `label "${c.label}" is ${c.label.length} chars (max ${LIMITS.label})`);
    if (!c.icon) err(w, 'icon required (one emoji)');
    jargon(w, c.label);
    jargon(w, c.plain);
    if (!c.plain) err(w, 'plain required (one plain-English sentence)');
    else if (c.plain.length > LIMITS.plain) err(w, `plain is ${c.plain.length} chars (max ${LIMITS.plain})`);
    if ('blurb' in c) warn(w, '"blurb" is no longer used — use "plain"');
    if (c.kind && !['core', 'external'].includes(c.kind)) warn(w, `unknown kind "${c.kind}" (use core or external)`);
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
    if (e.label && e.label.length > LIMITS.label) err(w, `label "${e.label}" is ${e.label.length} chars (max ${LIMITS.label})`);
    jargon(w, e.label);
  });

  relies.forEach((r, i) => {
    const w = `relies_on[${i}]`;
    if (!r.icon) err(w, 'icon required (one emoji)');
    jargon(w, r.label);
    jargon(w, r.plain);
    if (!r.label) err(w, 'label required');
    else if (r.label.length > LIMITS.label) err(w, `label "${r.label}" is ${r.label.length} chars (max ${LIMITS.label})`);
    if (!r.plain) err(w, 'plain required');
    else if (r.plain.length > LIMITS.plain) err(w, `plain is ${r.plain.length} chars (max ${LIMITS.plain})`);
    checkEvidenceList(w, r.evidence);
  });

  // The page lights each focused part when the narration first says a word from its label,
  // in focus order. Warn when that can't line up (the page then spreads the parts evenly).
  const compById = Object.fromEntries(comps.filter((c) => c && c.id).map((c) => [c.id, c]));
  const checkPartsOrder = (w, s) => {
    const said = String(s.narration || '').trim().split(/\s+/).map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
    let prev = -1;
    for (const id of s.focus || []) {
      const c = compById[id];
      if (!c || !c.label) continue;
      const key = partKey(c.label);
      const at = key.length > 2 ? said.findIndex((x) => x.startsWith(key)) : -1;
      if (at < 0) warn(w, `part "${c.label}" is not named in the narration — say "${key}" so it lights up at the right moment`);
      else if (at <= prev) warn(w, `part "${c.label}" is named out of focus order — name the parts in the order of "focus"`);
      else prev = at;
    }
  };

  const sceneIds = new Set();
  const perScene = [];
  scenes.forEach((s, i) => {
    const w = `scenes[${i}]${s?.id ? ` (${s.id})` : ''}`;
    if (!s.id || !ID.test(s.id)) err(w, 'id required');
    else if (sceneIds.has(s.id)) err(w, 'duplicate id');
    else sceneIds.add(s.id);
    if (!SCENE_KINDS.includes(s.kind)) err(w, `unknown kind "${s.kind}" (use ${SCENE_KINDS.join(', ')})`);
    if (!s.title) err(w, 'title required');
    else if (s.title.length > LIMITS.title) err(w, `title is ${s.title.length} chars (max ${LIMITS.title})`);
    jargon(w, s.title);
    jargon(w, s.narration);
    const n = words(s.narration);
    perScene.push([s.id, n]);
    if (n < LIMITS.sceneMin) err(w, `narration too short (${n} words, min ${LIMITS.sceneMin})`);
    if (n > LIMITS.sceneMax) err(w, `narration too long (${n} words, max ${LIMITS.sceneMax}) — split the scene`);
    if (/[`*#]|\]\(/.test(s.narration || '')) warn(w, 'narration contains markdown/code symbols — it is read aloud');
    if ('code' in s) err(w, '"code" is no longer supported — use "evidence"');
    (s.focus || []).forEach((id) => { if (!compIds.has(id)) err(w, `focus: unknown component "${id}"`); });
    (s.flow || []).forEach((id) => { if (!edgeIds.has(id)) err(w, `flow: unknown edge "${id}"`); });
    if (s.kind === 'parts') checkPartsOrder(w, s);
    checkEvidenceList(w, s.evidence);
  });
  ['example', 'relies_on'].forEach((k) => {
    if (!scenes.some((s) => s.kind === k)) err('scenes', `needs a scene of kind "${k}"`);
  });

  const total = perScene.reduce((t, [, n]) => t + n, 0);
  if (total > LIMITS.totalMax) err('scenes', `${total} words of narration in total — max ${LIMITS.totalMax} words`);
  const seconds = Math.round(total / 2.3 + scenes.length * 0.8);
  if (seconds > LIMITS.maxSeconds) {
    const longest = perScene.reduce((m, x) => (x[1] > m[1] ? x : m), ['?', -1]);
    warn('scenes', `~${seconds}s of narration — over the 2:15 cap, shorten the longest scene ("${longest[0]}")`);
  }

  return { errors, warnings, stats: { scenes: scenes.length, components: comps.length, words: total, seconds } };
}
