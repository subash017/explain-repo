import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { audioMixArgs, longestScene, overLimit } from '../scripts/export.mjs';
import { narrationHash, wordTimings } from '../scripts/voice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, 'fixture');
const scripts = path.join(here, '..', 'scripts');
const load = () => JSON.parse(fs.readFileSync(path.join(repo, 'story.json'), 'utf8'));

function renderFixtureToFile(voice) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-'));
  fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(load()));
  const args = [path.join(scripts, 'render.mjs'), path.join(dir, 'story.json'), '--repo', repo, '--out', path.join(dir, 'index.html')];
  if (voice) { fs.writeFileSync(path.join(dir, 'voice.json'), JSON.stringify(voice)); }
  execFileSync('node', args, { encoding: 'utf8' });
  return path.join(dir, 'index.html');
}

test('export refuses a page with no voice', () => {
  const html = renderFixtureToFile(); // captions-only
  const out = path.join(path.dirname(html), 'nested', 'tour.mp4');
  const r = spawnSync('node', [path.join(scripts, 'export.mjs'), html, '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /will not make a silent video/);
  assert.match(r.stderr + r.stdout, /s1, s2, s3, s4, s5/);
});

test('audio is placed at each scene start', () => {
  const a = audioMixArgs([{ id: 'a', start: 0 }, { id: 'b', start: 7.8 }], { a: 'a.mp3', b: 'b.mp3' }, 'out.wav').join(' ');
  assert.match(a, /adelay=0\|0/);
  assert.match(a, /adelay=7800\|7800/);
  assert.match(a, /amix=inputs=2:normalize=0/);
  assert.match(a, /-ar 24000 -ac 1/);
  assert.match(a, /out\.wav$/);
});

test('the longest scene is named by timeline duration', () => {
  assert.equal(longestScene([{ id: 'a', duration: 5 }, { id: 'b', duration: 21 }, { id: 'c', duration: 9 }]).id, 'b');
});

test('the 135 s cap counts the 0.8 s tail', () => {
  assert.ok(overLimit([{ id: 'a', start: 0, duration: 134.3 }]) > 135); // 134.3 + 0.8 = 135.1
  assert.equal(overLimit([{ id: 'a', start: 0, duration: 134.2 }]), 0); // 135.0 exactly is allowed
  assert.equal(overLimit([{ id: 'a', start: 0, duration: 100 }, { id: 'b', start: 100.8, duration: 20 }]), 0);
});

const hasTool = (c) => !spawnSync(c, ['-version']).error;
const E2E = !process.env.EXPLAIN_REPO_E2E;

test('real export has sound and fits 2:15', { skip: E2E, timeout: 900000 }, () => {
  assert.ok(hasTool('ffmpeg') && hasTool('ffprobe'), 'ffmpeg needed');
  // No real Kokoro here: each scene gets a tone of the right length, at a different pitch.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-e2e-'));
  const story = load();
  const voice = { voice: 'af_heart', scenes: {} };
  story.scenes.forEach((s, i) => {
    const dur = 4 + i * 0.5;
    const mp3 = path.join(tmp, `${s.id}.mp3`);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${440 + i * 110}:duration=${dur}`, '-ar', '24000', '-ac', '1', '-b:a', '64k', mp3]);
    voice.scenes[s.id] = { hash: narrationHash('af_heart', s.narration), duration: dur, mp3: fs.readFileSync(mp3).toString('base64'), words: wordTimings(s.narration, dur) };
  });
  const html = renderFixtureToFile(voice);
  const outDir = path.join(tmp, 'does', 'not', 'exist');
  const r = spawnSync('node', [path.join(scripts, 'export.mjs'), html, '--out', path.join(outDir, 'tour.mp4')], { encoding: 'utf8', timeout: 800000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' }));
  for (const [file, w, h] of [['tour.mp4', 1920, 1080], ['tour-vertical.mp4', 1080, 1920]]) {
    const p = probe(path.join(outDir, file));
    const v = p.streams.filter((s) => s.codec_type === 'video');
    const a = p.streams.filter((s) => s.codec_type === 'audio');
    assert.equal(v.length, 1); assert.equal(a.length, 1);
    assert.equal(v[0].width, w); assert.equal(v[0].height, h);
    assert.ok(parseFloat(p.format.duration) <= 135);
  }
});

test('export runs when the skill folder is reached through a symlink', () => {
  const html = renderFixtureToFile(); // captions-only, so export must refuse with exit 1
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ln-')), 'explain-repo');
  fs.symlinkSync(path.join(here, '..'), link, 'dir');
  const r = spawnSync('node', [path.join(link, 'scripts', 'export.mjs'), html], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.match(r.stderr + r.stdout, /will not make a silent video/);
});

test('without Playwright, export says how to install it into its own tools folder', () => {
  // a copy of the skill with no node_modules anywhere above it, run from a folder with none either
  const skill = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-'));
  fs.cpSync(scripts, path.join(skill, 'scripts'), { recursive: true });
  const voice = { voice: 'af_heart', scenes: {} };
  for (const s of load().scenes) voice.scenes[s.id] = { hash: narrationHash('af_heart', s.narration), duration: 3, mp3: 'SUQzBAAAAAAAI1RTU0U=', words: wordTimings(s.narration, 3) };
  const html = renderFixtureToFile(voice);
  const r = spawnSync('node', [path.join(skill, 'scripts', 'export.mjs'), html], { encoding: 'utf8', cwd: fs.mkdtempSync(path.join(os.tmpdir(), 'cwd-')), env: { ...process.env, NODE_PATH: '' } });
  assert.equal(r.status, 1, r.stderr + r.stdout);
  const dir = path.join(skill, '.export');
  assert.ok((r.stderr + r.stdout).includes(`Playwright is needed for video. Install it once with: npm install --prefix "${dir}" playwright-core`), r.stderr + r.stdout);
  assert.match(r.stderr + r.stdout, /npx playwright install chromium/);
});
