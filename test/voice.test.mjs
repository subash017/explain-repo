import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { narrationHash, planVoice, wordTimings } from '../scripts/voice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, 'fixture');
const scripts = path.join(here, '..', 'scripts');
const E2E = !process.env.EXPLAIN_REPO_E2E;

test('hash changes with text or voice', () => {
  assert.notEqual(narrationHash('af_heart', 'a'), narrationHash('af_heart', 'b'));
  assert.notEqual(narrationHash('af_heart', 'a'), narrationHash('am_adam', 'a'));
  assert.equal(narrationHash('af_heart', 'a').length, 16);
});

test('only changed scenes are re-voiced', () => {
  const story = { scenes: [{ id: 's1', narration: 'one' }, { id: 's2', narration: 'two' }] };
  const existing = { voice: 'af_heart', scenes: { s1: { hash: narrationHash('af_heart', 'one') }, s2: { hash: 'stale' } } };
  assert.deepEqual(planVoice(story, existing, 'af_heart'), { reuse: ['s1'], make: ['s2'] });
});

test('switching voice re-voices everything', () => {
  const story = { scenes: [{ id: 's1', narration: 'one' }] };
  const existing = { voice: 'af_heart', scenes: { s1: { hash: narrationHash('af_heart', 'one') } } };
  assert.deepEqual(planVoice(story, existing, 'am_adam').make, ['s1']);
});

test('no existing voice file means everything is made', () => {
  const story = { scenes: [{ id: 's1', narration: 'one' }] };
  assert.deepEqual(planVoice(story, null, 'af_heart'), { reuse: [], make: ['s1'] });
});

test('word timings are ordered and fit the clip', () => {
  const t = wordTimings('Before it learns anything it chops the plays into pieces', 4);
  assert.equal(t.length, 10); assert.equal(t[0].t, 0.15);
  t.slice(1).forEach((x, i) => assert.ok(x.t > t[i].t));
  assert.ok(t.at(-1).t <= 3.8);
});

test('a failed install exits 1 with a captions-only message', () => {
  const r = spawnSync('node', [path.join(scripts, 'voice.mjs'), path.join(repo, 'story.json')], {
    env: { ...process.env, EXPLAIN_REPO_VOICE_DIR: '/nonexistent/readonly', npm_config_offline: 'true' },
    encoding: 'utf8', timeout: 60000,
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /captions only/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

const isMp3 = (b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);

test('real Kokoro voice', { skip: E2E }, () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'voice-')), 'voice.json');
  const r = spawnSync('node', [path.join(scripts, 'voice.mjs'), path.join(repo, 'story.json'), '--out', out], { encoding: 'utf8', timeout: 600000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const v = JSON.parse(fs.readFileSync(out, 'utf8'));
  const ids = Object.keys(v.scenes);
  assert.equal(ids.length, 5);
  for (const id of ids) {
    assert.ok(v.scenes[id].duration > 1, `${id} duration`);
    assert.ok(isMp3(Buffer.from(v.scenes[id].mp3, 'base64')), `${id} mp3 header`);
  }
});

test('encodeMp3 makes a valid mp3 from a sine wave', { skip: E2E }, async () => {
  const { encodeMp3 } = await import('../scripts/voice.mjs');
  const dir = process.env.EXPLAIN_REPO_VOICE_DIR;
  assert.ok(dir, 'set EXPLAIN_REPO_VOICE_DIR to a dir with @breezystack/lamejs installed');
  const { pathToFileURL } = await import('node:url');
  const { Mp3Encoder } = await import(pathToFileURL(path.join(dir, 'node_modules/@breezystack/lamejs/dist/lamejs.js')).href);
  const rate = 24000, f = new Float32Array(rate);
  for (let i = 0; i < f.length; i++) f[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate);
  const mp3 = encodeMp3(f, rate, Mp3Encoder);
  assert.ok(mp3.length > 1000);
  assert.ok(isMp3(mp3));
});

test('voice runs when the skill folder is reached through a symlink', () => {
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ln-')), 'explain-repo');
  fs.symlinkSync(path.join(here, '..'), link, 'dir');
  const r = spawnSync('node', [path.join(link, 'scripts', 'voice.mjs'), path.join(repo, 'story.json'), '--out', path.join(path.dirname(link), 'voice.json')], {
    env: { ...process.env, EXPLAIN_REPO_VOICE_DIR: '/nonexistent/readonly', npm_config_offline: 'true' },
    encoding: 'utf8', timeout: 60000,
  });
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.match(r.stderr + r.stdout, /captions only/);
});
