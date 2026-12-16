#!/usr/bin/env node
// Voice: turn each scene's narration into an MP3 with Kokoro (local, free) and write voice.json.
// Usage: node voice.mjs explain-repo/story.json [--voice af_heart] [--dtype q8] [--out explain-repo/voice.json]
// Pure helpers are exported and need no installs. Kokoro and the MP3 encoder are loaded only
// inside ensureVoiceDeps(), so render/tests work with nothing installed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, loadStory } from './story.mjs';

export const DEFAULT_VOICE = 'af_heart';
export const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const MAX_SECONDS = 135;
const PAUSE_SECONDS = 0.8;

// ---- pure helpers -------------------------------------------------------

export function narrationHash(voiceId, text) {
  return crypto.createHash('sha256').update(`${voiceId}\n${text}`).digest('hex').slice(0, 16);
}

export function planVoice(story, existing, voiceId) {
  const reuse = [], make = [];
  const sameVoice = existing && existing.voice === voiceId;
  for (const s of story.scenes || []) {
    const old = sameVoice ? existing.scenes?.[s.id] : null;
    if (old && old.hash === narrationHash(voiceId, s.narration)) reuse.push(s.id);
    else make.push(s.id);
  }
  return { reuse, make };
}

export function wordTimings(text, durationSec) {
  const ws = String(text).trim().split(/\s+/).filter(Boolean);
  if (!ws.length) return [];
  const weight = ws.map((w) => (w.match(/\p{L}/gu) || []).length + 2);
  const total = weight.reduce((a, b) => a + b, 0);
  const first = 0.15;
  const span = Math.max(0, durationSec - 0.2 - first); // last word starts no later than duration - 0.2
  let acc = 0;
  return ws.map((w, i) => {
    const t = first + (acc / total) * span;
    acc += weight[i];
    return { w, t: Math.round(t * 1000) / 1000 };
  });
}

export function floatToInt16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    out[i] = Math.round(v < 0 ? v * 0x8000 : v * 0x7fff);
  }
  return out;
}

// Mono 64 kbps CBR MP3. Mp3Encoder is the class from @breezystack/lamejs.
export function encodeMp3(float32, rate, Mp3Encoder) {
  const enc = new Mp3Encoder(1, rate, 64);
  const pcm = floatToInt16(float32);
  const parts = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const chunk = enc.encodeBuffer(pcm.subarray(i, i + 1152));
    if (chunk.length) parts.push(chunk);
  }
  const tail = enc.flush();
  if (tail.length) parts.push(tail);
  return Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
}

// ---- install + load -----------------------------------------------------

function canWrite(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return true; }
  catch { return false; }
}

export function voiceDir() {
  if (process.env.EXPLAIN_REPO_VOICE_DIR) return process.env.EXPLAIN_REPO_VOICE_DIR;
  const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.voice');
  if (canWrite(skill)) return skill;
  return path.join(os.homedir(), '.cache', 'explain-repo', 'voice');
}

// Pick the ESM entry from package.json "exports" (import first). require.resolve would pick the
// CommonJS/IIFE build, which has no named exports when imported.
function pickEntry(e) {
  if (typeof e === 'string') return e;
  if (!e || typeof e !== 'object') return null;
  for (const k of ['import', 'default', 'module', 'require']) {
    const r = pickEntry(e[k]);
    if (r) return r;
  }
  return null;
}

function resolvePkg(dir, name) {
  const root = path.join(dir, 'node_modules', name);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const exp = pkg.exports && typeof pkg.exports === 'object' && '.' in pkg.exports ? pkg.exports['.'] : pkg.exports;
  const entry = pickEntry(exp) || pkg.module || pkg.main || 'index.js';
  return path.join(root, entry);
}

async function loadDeps(dir) {
  const { KokoroTTS } = await import(pathToFileURL(resolvePkg(dir, 'kokoro-js')).href);
  const { Mp3Encoder } = await import(pathToFileURL(resolvePkg(dir, '@breezystack/lamejs')).href);
  if (!KokoroTTS || !Mp3Encoder) throw new Error('voice packages loaded but look incomplete');
  return { KokoroTTS, Mp3Encoder };
}

export async function ensureVoiceDeps() {
  const dir = voiceDir();
  try { return await loadDeps(dir); } catch { /* not installed yet */ }
  console.log('Installing the narrator voice (one time, about 100 MB)…');
  try { fs.mkdirSync(dir, { recursive: true }); }
  catch (e) { throw new Error(`cannot create ${dir} (${e.code || e.message})`); }
  const r = spawnSync('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--prefix', dir,
    'kokoro-js@^1.2.1', '@breezystack/lamejs@^1.2.7'],
  { encoding: 'utf8', timeout: 600000, shell: process.platform === 'win32' });
  if (r.error || r.status !== 0) {
    const why = (r.error?.message || (r.stderr || '').split('\n').find((l) => /ERR|error/i.test(l)) || 'npm install failed').trim();
    throw new Error(`could not install the narrator voice (${why})`);
  }
  return loadDeps(dir);
}

// ---- main ---------------------------------------------------------------

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const storyPath = args._[0];
  if (!storyPath) throw new Error('usage: voice.mjs <story.json> [--voice af_heart] [--dtype q8] [--out voice.json]');
  const story = loadStory(storyPath);
  if (!Array.isArray(story.scenes) || !story.scenes.length) throw new Error('story has no scenes');
  const voiceId = typeof args.voice === 'string' ? args.voice : DEFAULT_VOICE;
  const dtype = typeof args.dtype === 'string' ? args.dtype : 'q8';
  const out = typeof args.out === 'string' ? args.out : path.join(path.dirname(storyPath), 'voice.json');

  let existing = null;
  try { existing = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* none yet */ }
  const plan = planVoice(story, existing, voiceId);

  const result = { version: 1, voice: voiceId, sampleRate: 24000, scenes: {} };
  let tts, Mp3Encoder;
  if (plan.make.length) {
    const deps = await ensureVoiceDeps();
    Mp3Encoder = deps.Mp3Encoder;
    tts = await deps.KokoroTTS.from_pretrained(MODEL, { dtype, device: 'cpu' });
  }
  let total = 0;
  for (const s of story.scenes) {
    let entry;
    if (plan.reuse.includes(s.id)) entry = existing.scenes[s.id];
    else {
      const audio = await tts.generate(s.narration, { voice: voiceId });
      const rate = audio.sampling_rate;
      result.sampleRate = rate;
      const duration = Math.round((audio.audio.length / rate) * 1000) / 1000;
      entry = {
        hash: narrationHash(voiceId, s.narration),
        duration,
        mp3: encodeMp3(audio.audio, rate, Mp3Encoder).toString('base64'),
        words: wordTimings(s.narration, duration),
      };
      console.log(`voice  ${s.id}  ${duration.toFixed(1)}s`);
    }
    if (plan.reuse.includes(s.id) && existing.sampleRate) result.sampleRate = existing.sampleRate;
    result.scenes[s.id] = entry;
    total += entry.duration;
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result));
  const n = story.scenes.length;
  console.log(`OK — ${plan.make.length} scenes voiced (${plan.reuse.length} reused), total ${clock(total)}`);
  if (total + PAUSE_SECONDS * n > MAX_SECONDS) {
    console.warn(`WARN voice: about ${clock(total + PAUSE_SECONDS * n)} with pauses — over the ${clock(MAX_SECONDS)} cap; shorten the longest scene`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    const why = String(e?.message || e).split('\n')[0];
    console.error(`ERROR voice: ${why} — the tour will render with captions only`);
    process.exit(1);
  });
}
