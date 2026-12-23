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
import { wordTimings } from './timeline.mjs';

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

// wordTimings lives in timeline.mjs so the tour page can share it.
export { wordTimings } from './timeline.mjs';

// Quiet stretches of at least 80 ms, as [start, end] seconds, judged against the loudest 10 ms.
export function findPauses(samples, rate) {
  const n = Math.max(1, Math.round(rate / 100));
  const rms = [];
  for (let i = 0; i < samples.length; i += n) {
    const end = Math.min(samples.length, i + n);
    let sum = 0;
    for (let j = i; j < end; j++) sum += samples[j] * samples[j];
    rms.push(Math.sqrt(sum / (end - i)));
  }
  const quiet = rms.reduce((a, b) => Math.max(a, b), 0) * 0.03;
  const out = [];
  for (let i = 0; i < rms.length; i++) {
    if (rms[i] > quiet) continue;
    const from = i;
    while (i < rms.length && rms[i] <= quiet) i++;
    if (i - from >= 8) out.push([(from * n) / rate, Math.min(samples.length, i * n) / rate]);
  }
  return out;
}

// Word start times that follow the real audio. Punctuation is matched to the pauses that were
// actually spoken; words between two matched pauses are spread by length. The match is the one
// whose stretches of speech are closest to the length their words should take.
export function alignWords(text, samples, rate) {
  const total = samples.length / rate;
  const plain = wordTimings(text, total);
  if (plain.length < 2) return plain;
  const pauses = findPauses(samples, rate);
  const lead = pauses.length && pauses[0][0] === 0 ? pauses.shift()[1] : 0;
  const tail = pauses.length && total - pauses.at(-1)[1] < 0.02 ? pauses.pop()[0] : total;
  const words = plain.map((x) => x.w);
  const acc = [0];
  for (const w of words) acc.push(acc.at(-1) + (w.match(/\p{L}|\p{N}/gu) || []).length + 2);
  const silent = [0];
  for (const [a, b] of pauses) silent.push(silent.at(-1) + b - a);
  const perUnit = (tail - lead - silent.at(-1)) / acc.at(-1);
  if (!(perUnit > 0)) return plain;

  // Break points: after word k-1. Missing a full stop is unlikely, missing a comma is common.
  const breaks = [{ k: 0, skip: 0 }];
  for (let k = 1; k < words.length; k++) {
    if (/[.!?]["'”’)]*$/.test(words[k - 1])) breaks.push({ k, skip: 1 });
    else if (/[,;:—–)]["'”’]*$/.test(words[k - 1])) breaks.push({ k, skip: 0.15 });
  }
  breaks.push({ k: words.length, skip: 0 });
  const marks = [[lead, lead], ...pauses, [tail, tail]];
  const B = breaks.length, M = marks.length;
  const best = Array.from({ length: B }, () => Array(M).fill(null));
  best[0][0] = { cost: 0 };
  for (let i = 1; i < B; i++) for (let j = 1; j < M; j++) {
    if ((i === B - 1) !== (j === M - 1)) continue;
    let missed = 0;
    for (let i0 = i - 1; i0 >= 0; i0--) {
      for (let j0 = j - 1; j0 >= 0; j0--) {
        if (!best[i0][j0]) continue;
        const inner = silent[j - 1] - silent[j0]; // pauses inside this stretch, not at a break
        const spoken = marks[j][0] - marks[j0][1] - inner;
        const want = (acc[breaks[i].k] - acc[breaks[i0].k]) * perUnit;
        const cost = best[i0][j0].cost + (spoken - want) ** 2 / want + missed + inner;
        if (!best[i][j] || cost < best[i][j].cost) best[i][j] = { cost, i0, j0 };
      }
      missed += breaks[i0].skip;
    }
  }
  const out = [];
  for (let i = B - 1, j = M - 1; best[i][j]?.i0 !== undefined;) {
    const { i0, j0 } = best[i][j];
    const from = marks[j0][1], span = marks[j][0] - from;
    const a = breaks[i0].k, b = breaks[i].k;
    for (let k = a; k < b; k++) out[k] = { w: words[k], t: Math.round((from + ((acc[k] - acc[a]) / (acc[b] - acc[a])) * span) * 1000) / 1000 };
    i = i0; j = j0;
  }
  return out.length === words.length ? out : plain;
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
  console.log('Installing the narrator voice (a few hundred MB, one time)…');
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

// Write via a temp file + rename, so a run cut off mid-write never leaves a broken voice.json.
function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

// The model is fetched from Hugging Face on first use; say plainly when that is what failed.
const DOWNLOAD_FAILED = /fetch|network|download|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|getaddrinfo|socket|certificate|\b(40[134]|5\d\d)\b/i;
async function loadModel(KokoroTTS, dtype) {
  try { return await KokoroTTS.from_pretrained(MODEL, { dtype, device: 'cpu' }); }
  catch (e) {
    if (DOWNLOAD_FAILED.test(String(e?.message || e))) throw new Error("couldn't download the narrator voice (network or Hugging Face unreachable)");
    throw e;
  }
}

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

  // Scenes that are still current are kept from the start, and voice.json is rewritten after every
  // new scene: a run that is cut off keeps what it finished, and the next run picks up from there.
  const result = { version: 1, voice: voiceId, sampleRate: existing?.sampleRate || 24000, scenes: {} };
  for (const id of plan.reuse) result.scenes[id] = existing.scenes[id];
  let tts, Mp3Encoder;
  if (plan.make.length) {
    const deps = await ensureVoiceDeps();
    Mp3Encoder = deps.Mp3Encoder;
    tts = await loadModel(deps.KokoroTTS, dtype);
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
        words: alignWords(s.narration, audio.audio, rate),
      };
      result.scenes[s.id] = entry;
      writeJsonAtomic(out, result);
      console.log(`voice  ${s.id}  ${duration.toFixed(1)}s`);
    }
    total += entry.duration;
  }
  writeJsonAtomic(out, result);
  const n = story.scenes.length;
  console.log(`OK — ${plan.make.length} scenes voiced (${plan.reuse.length} reused), total ${clock(total)}`);
  if (total + PAUSE_SECONDS * n > MAX_SECONDS) {
    console.warn(`WARN voice: about ${clock(total + PAUSE_SECONDS * n)} with pauses — over the ${clock(MAX_SECONDS)} cap; shorten the longest scene`);
  }
}

// Compare real paths: a skill folder installed as a symlink still counts as "run directly".
const isMain = () => { try { return import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href; } catch { return false; } };
if (process.argv[1] && isMain()) {
  main().catch((e) => {
    const why = String(e?.message || e).split('\n')[0];
    console.error(`ERROR voice: ${why} — the tour will render with captions only`);
    process.exit(1);
  });
}
