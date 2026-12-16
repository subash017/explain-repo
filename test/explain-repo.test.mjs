import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateStory, SCENE_KINDS, LIMITS } from '../scripts/story.mjs';
import { findJargon } from '../scripts/jargon.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, 'fixture');
const scripts = path.join(here, '..', 'scripts');
const load = () => JSON.parse(fs.readFileSync(path.join(repo, 'story.json'), 'utf8'));
const errorsOf = (mutate) => { const s = load(); mutate(s); return validateStory(s, repo).errors.join('\n'); };

test('the v2 fixture is valid', () => {
  const { errors, stats } = validateStory(load(), repo);
  assert.deepEqual(errors, []);
  assert.equal(stats.scenes, 5);
  assert.ok(stats.seconds <= 135);
});

test('limits and kinds are exported', () => {
  assert.deepEqual(SCENE_KINDS, ['what', 'parts', 'example', 'relies_on', 'recap']);
  assert.equal(LIMITS.totalMax, 280);
  assert.equal(LIMITS.maxSeconds, 135);
});

test('missing files are caught', () => {
  assert.match(errorsOf((s) => s.components[0].files.push('src/nope.py')), /file not found: src\/nope\.py/);
});

test('an anchor outside its range is caught, with the line it was found at', () => {
  assert.match(errorsOf((s) => { s.scenes[2].evidence[0].lines = [6, 8]; }), /found at line 4/);
});

test('an anchor that is not in the file is caught', () => {
  assert.match(errorsOf((s) => { s.scenes[2].evidence[0].anchor = 'def made_up('; }), /not in file at all/);
});

test('ranges past the end of a file are caught', () => {
  assert.match(errorsOf((s) => { s.scenes[4].evidence[0].lines = [5, 60]; }), /past end of file/);
});

test('ranges longer than 30 lines are caught', () => {
  const big = Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'er-'));
  fs.cpSync(repo, tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'src/big.py'), big);
  const s = load();
  s.scenes[4].evidence = [{ file: 'src/big.py', lines: [1, 35], anchor: 'x0 = 0' }];
  assert.match(validateStory(s, tmp).errors.join('\n'), /max 30/);
});

test('unknown ids in focus, flow and edges are caught', () => {
  const e = errorsOf((s) => { s.scenes[1].focus.push('ghost'); s.scenes[1].flow.push('e9'); s.edges[0].to = 'nowhere'; });
  assert.match(e, /unknown component "ghost"/);
  assert.match(e, /unknown edge "e9"/);
  assert.match(e, /unknown to "nowhere"/);
});

test('paths cannot escape the repo', () => {
  assert.match(errorsOf((s) => s.components[0].files.push('../../etc/passwd')), /file not found/);
});

test('render embeds real code and survives </script> in narration', { skip: 'replaced in Task 4' }, () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'er-')), 'tour.html');
  execFileSync('node', [path.join(scripts, 'render.mjs'), path.join(repo, 'story.json'), '--repo', repo, '--out', out]);
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  const data = /<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(data, 'data block present and not cut short');
  const parsed = JSON.parse(data[1]);
  assert.equal(parsed.scenes.length, 3);
  assert.deepEqual(parsed.scenes[1].code[0].src[0], 'def handle(request):');
  assert.match(parsed.scenes[1].narration, /<\/script>/);
});

test('render refuses an invalid story', { skip: 'replaced in Task 4' }, () => {
  const bad = load(); bad.scenes[1].code[0].anchor = 'nope nope';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'er-'));
  fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(bad));
  const r = spawnSync('node', [path.join(scripts, 'render.mjs'), path.join(dir, 'story.json'), '--repo', repo, '--out', path.join(dir, 'x.html')]);
  assert.notEqual(r.status, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'x.html')));
});

test('scan finds the entry point and its symbols', () => {
  const out = execFileSync('node', [path.join(scripts, 'scan.mjs'), '--repo', repo], { encoding: 'utf8' });
  assert.match(out, /src\/app\.py/);
  assert.match(out, /4 handle/);
});

test('scene narration outside 20–50 words is an error', () => {
  assert.match(errorsOf((s) => { s.scenes[0].narration = 'Too short.'; }), /min 20/);
  assert.match(errorsOf((s) => { s.scenes[0].narration = 'word '.repeat(51); }), /max 50/);
});

test('more than 280 words in total is an error', () => {
  assert.match(errorsOf((s) => { s.scenes.forEach((x) => { x.narration = 'word '.repeat(49); }); s.scenes.push({ ...s.scenes[1], id: 'x6' }); }), /280 words/);
});

test('every component needs an icon and a plain sentence', () => {
  const e = errorsOf((s) => { delete s.components[0].icon; s.components[1].plain = 'x'.repeat(81); });
  assert.match(e, /icon required/); assert.match(e, /plain.*80/);
});

test('every scene needs evidence and a known kind', () => {
  const e = errorsOf((s) => { s.scenes[1].evidence = []; s.scenes[2].kind = 'code'; });
  assert.match(e, /evidence: at least one/); assert.match(e, /unknown kind "code"/);
});

test('a tour needs an example scene and a relies_on scene', () => {
  const e = errorsOf((s) => { s.scenes = s.scenes.filter((x) => x.kind !== 'example' && x.kind !== 'relies_on'); });
  assert.match(e, /needs a scene of kind "example"/); assert.match(e, /needs a scene of kind "relies_on"/);
});

test('relies_on tiles are validated like components', () => {
  assert.match(errorsOf((s) => { s.relies_on[0].evidence[0].anchor = 'nope('; }), /relies_on\[0\].*not in file/);
  assert.match(errorsOf((s) => { s.relies_on = []; }), /relies_on: at least one/);
});

test('start_here and code are rejected as developer-only fields', () => {
  const e = errorsOf((s) => { s.start_here = []; s.scenes[0].code = []; });
  assert.match(e, /start_here.*no longer supported/); assert.match(e, /code.*use "evidence"/);
});

test('labels over 16 and titles over 40 chars are errors', () => {
  const e = errorsOf((s) => { s.components[0].label = 'x'.repeat(17); s.scenes[0].title = 'x'.repeat(41); });
  assert.match(e, /label.*16/); assert.match(e, /title.*40/);
});

test('scene counts outside 5–9 are errors', () => {
  assert.match(errorsOf((s) => { s.scenes = s.scenes.slice(0, 4); }), /at least 5 scenes/);
});

test('narration long enough to pass 2:15 warns with the longest scene', () => {
  const s = load();
  s.scenes = Array.from({ length: 9 }, (_, i) => ({ ...s.scenes[i % 5], id: `n${i}`, kind: SCENE_KINDS[i % 5], narration: 'word '.repeat(i === 3 ? 50 : 49) }));
  const r = validateStory(s, repo);
  assert.match(r.warnings.join('\n'), /over the 2:15 cap.*"n3"/);
});

test('jargon is flagged', () => {
  assert.deepEqual(findJargon('It calls an API to fetch prices.'), ['API']);
  assert.deepEqual(findJargon('The server restarts.'), ['server']);
  assert.deepEqual(findJargon('Two APIs, three servers and deploying often.'), ['APIs', 'servers', 'deploying']);
  assert.deepEqual(findJargon('A query and a library; see the queries.'), ['query', 'library', 'queries']);
});

test('jargon explained in the same sentence passes', () => {
  assert.deepEqual(findJargon('It asks an API (a service other programs can talk to) for prices.'), []);
  assert.deepEqual(findJargon('It uses a database — that is, a filing cabinet for data.'), []);
  assert.deepEqual(findJargon('It uses a database — which is a filing cabinet.'), []);
  assert.deepEqual(findJargon('It uses a database. It is big.'), ['database']);
});

test('file and code names are always flagged', () => {
  assert.deepEqual(findJargon('Everything starts in train.py.'), ['train.py']);
  assert.deepEqual(findJargon('It calls get_batch every step.'), ['get_batch']);
  assert.deepEqual(findJargon('The trackEvent helper (a small helper) logs it.'), ['trackEvent']);
  assert.deepEqual(findJargon('See config.json (the settings) first.'), ['config.json']);
});

test('ordinary words that contain banned words are fine', () => {
  assert.deepEqual(findJargon('A classic, classy, functional office.'), []);
  assert.deepEqual(findJargon('Shakespeare, OpenAI, e.g. GPT-2 scored 2.5, i.e. fine.'), []);
});

test('validator reports jargon with its location', () => {
  assert.match(errorsOf((s) => { s.scenes[0].narration += ' It uses a tensor.'; }), /scenes\[0\].*jargon "tensor" — explain it in the same sentence or say it plainly/);
  assert.match(errorsOf((s) => { s.scenes[1].title = 'The server'; }), /scenes\[1\].*jargon "server"/);
  assert.match(errorsOf((s) => { s.components[0].plain = 'Calls the API.'; }), /components\[0\].*jargon "API"/);
  assert.match(errorsOf((s) => { s.components[0].label = 'Server'; }), /components\[0\].*jargon "Server"/);
  assert.match(errorsOf((s) => { s.relies_on[0].plain = 'Uses a SDK.'; }), /relies_on\[0\].*jargon "SDK"/);
  assert.match(errorsOf((s) => { s.repo.tagline = 'A REST API.'; }), /repo\.tagline.*jargon "API"/);
});
