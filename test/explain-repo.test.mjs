import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateStory, SCENE_KINDS, LIMITS } from '../scripts/story.mjs';
import { findJargon } from '../scripts/jargon.mjs';
import { narrationHash, wordTimings } from '../scripts/voice.mjs';
import { timeline, hashNarration, wordTimings as timelineWordTimings } from '../scripts/timeline.mjs';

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

// ---- render (Task 4) ----------------------------------------------------------------
const SILENT_MP3 = 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA'; // stub: render only embeds it
function fakeVoice({ staleScene } = {}) {
  const v = { version: 1, voice: 'af_heart', sampleRate: 24000, scenes: {} };
  for (const s of load().scenes) {
    const text = s.id === staleScene ? s.narration + ' (old wording)' : s.narration;
    v.scenes[s.id] = { hash: narrationHash('af_heart', text), duration: 6, mp3: SILENT_MP3, words: wordTimings(s.narration, 6) };
  }
  return v;
}
function renderFixture({ voice, mutate, withStdout } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'er-'));
  const story = load(); if (mutate) mutate(story);
  fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(story));
  if (voice) fs.writeFileSync(path.join(dir, 'voice.json'), JSON.stringify(voice));
  const out = path.join(dir, 'index.html');
  const stdout = execFileSync('node', [path.join(scripts, 'render.mjs'), path.join(dir, 'story.json'), '--repo', repo, '--out', out], { encoding: 'utf8' });
  const html = fs.readFileSync(out, 'utf8');
  return withStdout ? { html, stdout } : html;
}
function extractData(html) {
  const m = /<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'data block present and not cut short');
  return m[1];
}

test('render shows no code, file names or anchors', () => {
  const html = renderFixture();
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  for (const f of ['app.py', 'store.py', 'def ', 'evidence', 'class Store']) assert.ok(!html.includes(f), f);
});

test('render embeds voice audio and word timings when voice.json matches', () => {
  const html = renderFixture({ voice: fakeVoice() });
  assert.match(html, /"audio":\{"[a-z]/); assert.match(html, /"words":\{/);
  const d = JSON.parse(extractData(html));
  assert.equal(Object.keys(d.audio).length, 5);
  assert.ok(d.timeline.every((t) => t.audio && t.duration === 6));
});

test('a scene edited after voicing loses its audio and warns', () => {
  const { html, stdout } = renderFixture({ voice: fakeVoice({ staleScene: 's2' }), withStdout: true });
  assert.match(stdout, /scene "s2": narration changed/);
  const d = JSON.parse(extractData(html));
  assert.ok(!d.audio.s2); assert.ok(!d.words.s2); assert.ok(d.audio.s1);
  assert.equal(d.timeline[1].audio, false);
});

test('no voice.json renders captions-only with a note', () => {
  const { html, stdout } = renderFixture({ withStdout: true });
  assert.match(stdout, /captions only/);
  assert.deepEqual(JSON.parse(extractData(html)).audio, {});
});

test('narration with & < quotes and </script> renders safely', () => {
  const html = renderFixture({ mutate: (s) => { s.scenes[0].narration += ' (Aside) Tom & Jerry say "hi" </script><b>'; } }); // "(" keeps the jargon check from flagging "script"
  assert.ok(!html.includes('</script><b>'));
  assert.match(JSON.parse(extractData(html)).scenes[0].narration, /Tom & Jerry say "hi" <\/script><b>$/);
});

test('timeline uses voiced durations and estimates the rest', () => {
  const t = timeline([{ id: 'a', narration: 'w '.repeat(23) }, { id: 'b', narration: 'w '.repeat(23) }], { voice: 'af_heart', scenes: { a: { hash: narrationHash('af_heart', 'w '.repeat(23)), duration: 7 } } });
  assert.deepEqual(t.map((x) => [x.start, x.duration, x.audio]), [[0, 7, true], [7.8, 10, false]]);
});

test('the page-side hash matches voice.mjs narrationHash', () => {
  for (const t of ['', 'a', 'w '.repeat(23), 'Café — naïve “quotes” & </script> 🙂', 'x'.repeat(200)]) assert.equal(hashNarration('af_heart', t), narrationHash('af_heart', t));
});

test('voice.mjs re-exports the same wordTimings as timeline.mjs', () => {
  assert.equal(wordTimings, timelineWordTimings);
});

test('render refuses an invalid story', () => {
  const bad = load(); bad.scenes[1].evidence[0].anchor = 'nope nope';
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

test('scan lists outside services with file:line', () => {
  const out = execFileSync('node', [path.join(scripts, 'scan.mjs'), '--repo', repo], { encoding: 'utf8' });
  const section = out.split('## Outside services')[1];
  assert.ok(section, 'has an Outside services section');
  assert.match(section.split('\n## ')[0], /STORE_URL.*src\/store\.py:7/);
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

test('a tagline with $ patterns renders as written', () => {
  const tagline = "Shows prices in $' quickly.";
  const html = renderFixture({ mutate: (s) => { s.repo.tagline = tagline; s.repo.name = "fix$&ture"; } });
  assert.equal((html.match(/id="data"/g) || []).length, 1);
  const d = JSON.parse(extractData(html));
  assert.equal(d.repo.tagline, tagline);
  assert.match(html, /<title>fix\$&amp;ture — explained<\/title>/);
  assert.ok(html.includes(`<meta name="description" content="${tagline}">`));
});

test('edge labels are jargon-checked and capped at 16 chars', () => {
  assert.match(errorsOf((s) => { s.edges[0].label = 'calls the API'; }), /edges\[0\] \(e1\).*jargon "API"/);
  assert.match(errorsOf((s) => { s.edges[1].label = 'x'.repeat(17); }), /edges\[1\] \(e2\).*label "x+" is 17 chars \(max 16\)/);
  assert.equal(errorsOf((s) => { s.edges[0].label = 'x'.repeat(16); }), '');
});

const warningsOf = (mutate) => { const s = load(); mutate(s); return validateStory(s, repo).warnings.join('\n'); };

test('parts scene warns when a part is not named in focus order', () => {
  assert.doesNotMatch(warningsOf(() => {}), /scenes\[1\]/);
  const swapped = warningsOf((s) => { s.scenes[1].focus = ['store', 'app']; });
  assert.match(swapped, /scenes\[1\] \(s2\).*"Front desk".*out of focus order/);
  const missing = warningsOf((s) => { s.scenes[1].narration = s.scenes[1].narration.replace(/memory/gi, 'notebook'); });
  assert.match(missing, /scenes\[1\] \(s2\).*"Memory".*not named in the narration/);
  // a warning, never an error
  assert.equal(errorsOf((s) => { s.scenes[1].focus = ['store', 'app']; }), '');
});
