#!/usr/bin/env node
// Usage: node render.mjs explain-repo/story.json [--repo .] [--out explain-repo/index.html]
// Validates the story, embeds the real source lines, writes one offline HTML file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, loadStory, validateStory, readLines } from './story.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// Where the "made with explain-repo" footer links. Change if you fork.
const CREDIT_URL = 'https://github.com/subashjayakumar/explain-repo';
const args = parseArgs(process.argv.slice(2));
const storyPath = args._[0] || 'explain-repo/story.json';
const repoDir = path.resolve(args.repo || '.');
const outPath = path.resolve(args.out || path.join(path.dirname(storyPath), 'index.html'));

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
edges.forEach((e) => (out[e.from] ||= []).push(e.to));
const indeg = Object.fromEntries(comps.map((c) => [c.id, 0]));
edges.forEach((e) => indeg[e.to]++);
// Kahn-style relaxation, ignoring back edges (cycles) by capping iterations.
for (let iter = 0; iter < comps.length; iter++) {
  let changed = false;
  for (const e of edges) {
    if (e.from === e.to) continue;
    if (rank[e.to] < rank[e.from] + 1 && rank[e.from] + 1 < comps.length) { rank[e.to] = rank[e.from] + 1; changed = true; }
  }
  if (!changed) break;
}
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

// ---- embed the real code ----------------------------------------------------------
const repoUrl = story.repo.url ? story.repo.url.replace(/\/$/, '') : null;
const ref = story.repo.ref || 'HEAD';
const scenes = story.scenes.map((s) => ({
  ...s,
  code: (s.code || []).map((c) => {
    const lines = readLines(repoDir, c.file).slice(c.lines[0] - 1, c.lines[1]);
    // strip common indentation so deep methods don't hug the right edge
    const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
    return {
      ...c,
      src: lines.map((l) => l.slice(Number.isFinite(ind) ? ind : 0)),
      href: repoUrl ? `${repoUrl}/blob/${ref}/${c.file}#L${c.lines[0]}-L${c.lines[1]}` : null,
    };
  }),
}));
const startHere = (story.start_here || []).map((h) => ({ ...h, href: repoUrl && h.file ? `${repoUrl}/blob/${ref}/${h.file}` : null }));

const data = { repo: story.repo, components: comps, edges, scenes, startHere, layout, generated: new Date().toISOString().slice(0, 10) };
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const template = fs.readFileSync(path.join(here, 'template.html'), 'utf8');
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const html = template
  .replace('__TITLE__', esc(`${story.repo.name} — explained`))
  .replace('__DESC__', esc(story.repo.tagline))
  .replace('__CREDIT__', CREDIT_URL)
  .replace('__DATA__', () => json);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);
console.log(`Rendered ${path.relative(process.cwd(), outPath)} — ${stats.scenes} scenes, ~${stats.minutes} min. Open it in a browser.`);
