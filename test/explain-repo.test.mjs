import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateStory } from '../scripts/story.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, 'fixture');
const scripts = path.join(here, '..', 'scripts');
const load = () => JSON.parse(fs.readFileSync(path.join(repo, 'story.json'), 'utf8'));
const errorsOf = (mutate) => { const s = load(); mutate(s); return validateStory(s, repo).errors.join('\n'); };

test('the fixture story is valid', () => {
  const { errors, stats } = validateStory(load(), repo);
  assert.deepEqual(errors, []);
  assert.equal(stats.scenes, 3);
});

test('missing files are caught', () => {
  assert.match(errorsOf((s) => s.components[0].files.push('src/nope.py')), /file not found: src\/nope\.py/);
});

test('an anchor outside its range is caught, with the line it was found at', () => {
  assert.match(errorsOf((s) => { s.scenes[1].code[0].lines = [6, 8]; }), /found at line 4/);
});

test('an anchor that is not in the file is caught', () => {
  assert.match(errorsOf((s) => { s.scenes[1].code[0].anchor = 'def made_up('; }), /not in file at all/);
});

test('ranges past the end of a file are caught', () => {
  assert.match(errorsOf((s) => { s.scenes[2].code[0].lines = [5, 60]; }), /past end of file/);
});

test('ranges longer than 30 lines are caught', () => {
  const big = Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'er-'));
  fs.cpSync(repo, tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'src/big.py'), big);
  const s = load();
  s.scenes[2].code = [{ file: 'src/big.py', lines: [1, 35], anchor: 'x0 = 0' }];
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

test('render embeds real code and survives </script> in narration', () => {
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

test('render refuses an invalid story', () => {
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
