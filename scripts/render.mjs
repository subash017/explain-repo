#!/usr/bin/env node
// Usage: node render.mjs explain-repo/story.json [--repo .] [--voice explain-repo/voice.json] [--out explain-repo/index.html]
// Validates the story, merges the narrator voice (if any) and writes one offline HTML tour page.
// No code, file names or evidence go into the page: evidence is checked here and left behind.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, loadStory, validateStory } from './story.mjs';
import { narrationHash } from './voice.mjs';
import { timeline, timelineLength } from './timeline.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// Where the "made with explain-repo" footer links. Change if you fork.
const CREDIT_URL = 'https://github.com/subash017/explain-repo';
const args = parseArgs(process.argv.slice(2));
const storyPath = args._[0] || 'explain-repo/story.json';
const repoDir = path.resolve(args.repo || '.');
const outPath = path.resolve(args.out || path.join(path.dirname(storyPath), 'index.html'));
const voicePath = path.resolve(args.voice || path.join(path.dirname(storyPath), 'voice.json'));

const story = loadStory(storyPath);
const { errors, warnings, stats } = validateStory(story, repoDir);
warnings.forEach((w) => console.log(`warn  ${w}`));
if (errors.length) {
  errors.forEach((e) => console.log(`ERROR ${e}`));
  console.log(`\nNot rendered: ${errors.length} validation error(s). Run validate.mjs and fix them.`);
  process.exit(1);
}

// ---- layout: longest-path layering + one barycenter pass -------------------------
const comps = story.components;
const edges = story.edges || [];
const rank = Object.fromEntries(comps.map((c) => [c.id, 0]));
const out = {};
edges.forEach((e) => { if (e.from !== e.to) (out[e.from] ||= []).push(e); });
const indeg = Object.fromEntries(comps.map((c) => [c.id, 0]));
edges.forEach((e) => { if (e.from !== e.to) indeg[e.to]++; });
// 1) find back edges with a DFS (entry points first, then sources, then declaration order) so cycles
//    like "decorator -> context -> decorator" don't stretch the layout.
const back = new Set();
const state = {}; // 1 = on stack, 2 = done
const topo = [];
function dfs(id) {
  state[id] = 1;
  for (const e of out[id] || []) {
    if (state[e.to] === 1) back.add(e);
    else if (!state[e.to]) dfs(e.to);
  }
  state[id] = 2;
  topo.push(id);
}
// roots: what you run (kind "entry") first, then true sources, then everything else
[...comps.filter((c) => c.kind === 'entry'), ...comps.filter((c) => indeg[c.id] === 0), ...comps].forEach((c) => { if (!state[c.id]) dfs(c.id); });
// 2) longest path over the remaining DAG, in topological order
topo.reverse().forEach((id) => {
  for (const e of out[id] || []) if (!back.has(e)) rank[e.to] = Math.max(rank[e.to], rank[id] + 1);
});
// 3) pull pure sources (e.g. external services, config) down next to what they feed
comps.forEach((c) => {
  if (indeg[c.id] === 0 && (out[c.id] || []).length) {
    const targets = out[c.id].filter((e) => !back.has(e)).map((e) => rank[e.to]);
    if (targets.length) rank[c.id] = Math.max(rank[c.id], Math.min(...targets) - 1);
  }
});
comps.forEach((c) => { if (Number.isInteger(c.col)) rank[c.id] = c.col; });
const cols = [];
comps.forEach((c) => (cols[rank[c.id]] ||= []).push(c.id));
const colsClean = cols.filter(Boolean);
// order within each rank (one barycenter pass); positions are computed in the browser
// so the map can flip between left-to-right and top-to-bottom to fit the screen.
const order = {};
colsClean.forEach((ids, ci) => {
  if (ci > 0) {
    const preds = (id) => edges.filter((e) => e.to === id && order[e.from] !== undefined && rankOf(e.from) < ci).map((e) => order[e.from]);
    const bary = (id) => { const p = preds(id); return p.length ? p.reduce((x, y) => x + y) / p.length : 1e9; };
    ids.sort((a, b) => bary(a) - bary(b));
  }
  ids.forEach((id, ri) => { order[id] = ri; });
});
function rankOf(id) { return colsClean.findIndex((c) => c.includes(id)); }
const layout = { ranks: colsClean, order };

// ---- voice: keep only audio whose narration hasn't changed since it was voiced --------
let voice = null;
if (fs.existsSync(voicePath)) {
  try { voice = JSON.parse(fs.readFileSync(voicePath, 'utf8')); }
  catch (e) { console.log(`warn  voice.json unreadable (${e.message.split('\n')[0]}) — captions only`); }
} else {
  console.log('note  no voice.json — captions only (run voice.mjs for a narrator)');
}
const audio = {};
const words = {};
if (voice) {
  for (const s of story.scenes) {
    const v = voice.scenes?.[s.id];
    if (!v) { console.log(`warn  scene "${s.id}": no voice yet — re-run voice.mjs`); continue; }
    if (v.hash !== narrationHash(voice.voice, s.narration)) { console.log(`warn  scene "${s.id}": narration changed since it was voiced — re-run voice.mjs`); continue; }
    if (!v.mp3) continue;
    audio[s.id] = v.mp3;
    words[s.id] = v.words || [];
  }
}
// timeline() re-checks freshness itself; drop entries with no usable mp3 so it agrees with `audio`.
const usable = voice ? { voice: voice.voice, scenes: Object.fromEntries(Object.keys(audio).map((id) => [id, voice.scenes[id]])) } : null;
const tl = timeline(story.scenes, usable);

// ---- page data: plain words only ------------------------------------------------------
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const data = {
  repo: pick(story.repo, ['name', 'tagline']),
  components: comps.map((c) => pick(c, ['id', 'label', 'icon', 'plain', 'kind'])),
  edges: edges.map((e) => pick(e, ['id', 'from', 'to', 'label'])),
  relies_on: (story.relies_on || []).map((r) => pick(r, ['icon', 'label', 'plain'])),
  scenes: story.scenes.map((s) => ({ id: s.id, kind: s.kind, title: s.title, narration: s.narration, focus: s.focus || [], flow: s.flow || [] })),
  layout,
  timeline: tl,
  audio,
  words,
};
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const template = fs.readFileSync(path.join(here, 'template.html'), 'utf8');
// the page runs the same timeline/wordTimings code as render and export
const timelineSrc = fs.readFileSync(path.join(here, 'timeline.mjs'), 'utf8').replace(/^export /gm, '');
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const html = template
  .replace('__TITLE__', esc(`${story.repo.name} — explained`))
  .replace('__DESC__', esc(story.repo.tagline))
  .replace('__CREDIT__', CREDIT_URL)
  .replace('__TIMELINE__', () => timelineSrc)
  .replace('__DATA__', () => json);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);
const secs = Math.round(timelineLength(tl));
const voiced = Object.keys(audio).length;
const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
console.log(`Rendered ${path.relative(process.cwd(), outPath) || outPath} — ${stats.scenes} scenes, about ${clock}, ${voiced ? `${voiced}/${stats.scenes} scenes voiced` : 'captions only'}. Open it in a browser.`);
