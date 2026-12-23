import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { alignWords, narrationHash, planVoice, wordTimings } from '../scripts/voice.mjs';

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

// A stand-in for Kokoro and the MP3 encoder, installed where voice.mjs looks for them, so the
// main loop runs here with no download. FAKE_TTS picks how it behaves.
function fakeVoiceDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-voice-'));
  const pkg = (name, src) => {
    const d = path.join(dir, 'node_modules', name); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name, type: 'module', main: 'index.js' }));
    fs.writeFileSync(path.join(d, 'index.js'), src);
  };
  pkg('kokoro-js', `let n = 0;
export class KokoroTTS {
  static async from_pretrained() {
    if (process.env.FAKE_TTS === 'offline') throw new TypeError('fetch failed');
    if (process.env.FAKE_TTS === 'bad') throw new Error('unsupported dtype "q3"');
    return new KokoroTTS();
  }
  async generate() {
    n++;
    if (process.env.FAKE_TTS === 'die-at-3' && n === 3) process.exit(9);
    return { audio: new Float32Array(24000), sampling_rate: 24000 };
  }
}`);
  pkg('@breezystack/lamejs', `export class Mp3Encoder {
  encodeBuffer() { return new Uint8Array([0xff, 0xfb, 0x90, 0x00]); }
  flush() { return new Uint8Array(0); }
}`);
  return dir;
}
const runVoice = (dir, out, mode) => spawnSync('node', [path.join(scripts, 'voice.mjs'), path.join(repo, 'story.json'), '--out', out], {
  env: { ...process.env, EXPLAIN_REPO_VOICE_DIR: dir, FAKE_TTS: mode }, encoding: 'utf8', timeout: 60000,
});

test('a run cut off part way keeps finished scenes, and the next run resumes', () => {
  const dir = fakeVoiceDir();
  const out = path.join(dir, 'voice.json');
  const r1 = runVoice(dir, out, 'die-at-3');
  assert.equal(r1.status, 9, r1.stderr + r1.stdout);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(out, 'utf8')).scenes).sort(), ['s1', 's2']);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes('voice.json') && f !== 'voice.json'), []); // no temp files left
  const r2 = runVoice(dir, out, 'ok');
  assert.equal(r2.status, 0, r2.stderr + r2.stdout);
  assert.match(r2.stdout, /3 scenes voiced \(2 reused\)/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(out, 'utf8')).scenes).sort(), ['s1', 's2', 's3', 's4', 's5']);
});

test('a failed voice download says so plainly; other failures keep their reason', () => {
  const dir = fakeVoiceDir();
  const off = runVoice(dir, path.join(dir, 'voice.json'), 'offline');
  assert.equal(off.status, 1);
  assert.match(off.stderr, /ERROR voice: couldn't download the narrator voice \(network or Hugging Face unreachable\) — the tour will render with captions only/);
  const bad = runVoice(dir, path.join(dir, 'voice.json'), 'bad');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /ERROR voice: .*unsupported dtype "q3".* — the tour will render with captions only/);
});

test('words follow the pauses that were really spoken', () => {
  const rate = 8000;
  // 0.4 s quiet, "One two three." 1 s, 1 s quiet, "Four five six." 1 s, 0.4 s quiet
  const samples = new Float32Array(rate * 3.8);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    if ((t >= 0.4 && t < 1.4) || (t >= 2.4 && t < 3.4)) samples[i] = 0.5 * Math.sin(i);
  }
  const words = alignWords('One two three. Four five six.', samples, rate);
  assert.deepEqual(words.map((x) => x.w), ['One', 'two', 'three.', 'Four', 'five', 'six.']);
  assert.ok(Math.abs(words[0].t - 0.4) < 0.03);
  assert.ok(words[2].t < 1.4);
  assert.ok(Math.abs(words[3].t - 2.4) < 0.03, `Four at ${words[3].t}`);
});
test('audio with no pauses or no sound still gives every word an increasing time', () => {
  for (const level of [0, 0.5]) {
    const words = alignWords('One, two. Three four', new Float32Array(16000).fill(level), 8000);
    assert.equal(words.length, 4);
    words.slice(1).forEach((x, i) => assert.ok(x.t > words[i].t));
  }
});
