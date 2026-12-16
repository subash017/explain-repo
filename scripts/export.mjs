#!/usr/bin/env node
// Record a rendered tour as videos with sound: a 16:9 MP4 and a 9:16 MP4 (and optionally a GIF).
//
//   node export.mjs explain-repo/index.html [--format landscape|vertical|both]
//        [--out explain-repo/tour.mp4] [--gif] [--chrome /path/to/chrome]
//
// Needs Playwright and ffmpeg. Playwright is looked for next to the skill, then in the current
// folder, then in the skill's own tools folder (see exportToolsDir()).
// The page is stepped frame by frame (window.__tour.seek), so the result does not depend on
// how fast this computer is. Each scene's recorded voice is mixed in at its start time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseArgs } from './story.mjs';

const FPS = 30;
const TAIL = 0.8; // seconds of picture after the last word
const MAX_SECONDS = 135;
const FORMATS = {
  landscape: { suffix: '', viewport: { width: 1440, height: 810 }, scale: 1.3333, query: '?record', size: '1920x1080' },
  vertical: { suffix: '-vertical', viewport: { width: 540, height: 960 }, scale: 2, query: '?record&layout=vertical', size: '1080x1920' },
};

// ffmpeg arguments that lay every scene's MP3 at its start time and mix them into one 24 kHz mono WAV.
export function audioMixArgs(timeline, mp3Paths, outWav) {
  const items = timeline.filter((t) => mp3Paths[t.id]);
  const args = [];
  for (const t of items) args.push('-i', mp3Paths[t.id]);
  const delays = items.map((t, i) => { const ms = Math.round(t.start * 1000); return `[${i}:a]adelay=${ms}|${ms}[a${i}]`; });
  const last = timeline[timeline.length - 1];
  const total = last && Number.isFinite(last.duration) ? last.start + last.duration + TAIL : 0;
  // pad with silence so the sound is never shorter than the picture (-shortest would cut the video)
  const tail = total ? `,apad=whole_dur=${total.toFixed(3)}` : '';
  const mix = `${items.map((_, i) => `[a${i}]`).join('')}amix=inputs=${items.length}:normalize=0${tail}[m]`;
  return [...args, '-filter_complex', [...delays, mix].join(';'), '-map', '[m]', '-ar', '24000', '-ac', '1', outWav];
}

export function longestScene(timeline) {
  return timeline.reduce((a, b) => (b.duration > a.duration ? b : a), timeline[0]);
}

export function totalFrames(timeline) {
  const last = timeline[timeline.length - 1];
  return Math.ceil(FPS * (last.start + last.duration + TAIL));
}

// Errors are thrown (never process.exit) so main() can clean up its temp dir and browser first.
class ExportError extends Error {}
function die(msg) { throw new ExportError(msg); }

// Full output length is the voiced timeline plus the silent tail; the 2:15 cap covers all of it.
export function overLimit(timeline) {
  const last = timeline[timeline.length - 1];
  const seconds = last ? last.start + last.duration + TAIL : 0;
  return seconds > MAX_SECONDS ? seconds : 0;
}

function canWrite(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return true; }
  catch { return false; }
}

// Where `npm install --prefix` puts Playwright for this skill: same rule as voice.mjs voiceDir().
export function exportToolsDir() {
  const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.export');
  if (canWrite(skill)) return skill;
  return path.join(os.homedir(), '.cache', 'explain-repo', 'export');
}

async function loadPlaywright() {
  for (const name of ['playwright-core', 'playwright']) {
    try { return await import(name); } catch {} // next to the skill
  }
  for (const dir of [process.cwd(), exportToolsDir()]) {
    const req = createRequire(path.join(dir, 'noop.js'));
    for (const name of ['playwright-core', 'playwright']) {
      try { return req(name); } catch {}
    }
  }
  return null;
}

function readData(html) {
  const m = /<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(fs.readFileSync(html, 'utf8'));
  if (!m) die(`${html} is not a page made by render.mjs`);
  return JSON.parse(m[1]);
}

function runFfmpeg(a) {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
  if (r.status) die('ffmpeg failed');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const html = path.resolve(args._[0] || 'explain-repo/index.html');
  if (!fs.existsSync(html)) die(`not found: ${html} — run render.mjs first`);
  const outPath = path.resolve(args.out || path.join(path.dirname(html), 'tour.mp4'));
  const format = args.format === true ? 'both' : (args.format || 'both');
  if (!['landscape', 'vertical', 'both'].includes(format)) die('--format must be landscape, vertical or both');
  const formats = format === 'both' ? ['landscape', 'vertical'] : [format];

  const data = readData(html);
  const tl = data.timeline || [];
  const missing = tl.filter((t) => !t.audio || !data.audio?.[t.id]).map((t) => t.id);
  if (!tl.length || missing.length) {
    die(`no recorded voice for scene(s) ${missing.join(', ') || '(none)'} — run voice.mjs and render.mjs first (explain-repo will not make a silent video)`);
  }

  const pw = await loadPlaywright();
  if (!pw) {
    die(`Playwright is needed for video. Install it once with: npm install --prefix "${exportToolsDir()}" playwright-core\n`
      + '      It uses your installed Google Chrome. No Chrome? Also run: npx playwright install chromium');
  }
  const chromium = pw.chromium || pw.default?.chromium;
  const chromeGuess = [
    args.chrome, process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean).find((p) => fs.existsSync(p));
  if (spawnSync('ffmpeg', ['-version']).error) die('ffmpeg is required to encode the video (brew install ffmpeg / apt install ffmpeg / winget install ffmpeg)');

  const total = overLimit(tl);
  if (total) {
    const l = longestScene(tl);
    const title = (data.scenes.find((s) => s.id === l.id) || {}).title || l.id;
    console.log(`warn  the tour is ${Math.round(total)}s, over the ${MAX_SECONDS}s limit for most platforms. Longest scene: "${title}" (${l.id}, ${l.duration.toFixed(1)}s) — shorten its narration.`);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explain-repo-'));
  try {
    // the sound: each scene's MP3 written out, then mixed once for both formats
    const mp3s = {};
    for (const t of tl) { mp3s[t.id] = path.join(tmp, `${t.id}.mp3`); fs.writeFileSync(mp3s[t.id], Buffer.from(data.audio[t.id], 'base64')); }
    const wav = path.join(tmp, 'mix.wav');
    runFfmpeg([...audioMixArgs(tl, mp3s, wav)]);

    let browser;
    try { browser = await chromium.launch(chromeGuess ? { executablePath: chromeGuess } : {}); }
    catch (e) { die(`could not start a browser (${e.message.split('\n')[0]}). Try: npx playwright install chromium, or pass --chrome <path>`); }

    const frames = totalFrames(tl);
    const base = outPath.replace(/\.mp4$/i, '');
    const written = {};
    try {
      for (const name of formats) {
        const f = FORMATS[name];
        const file = `${base}${f.suffix}.mp4`;
        const silent = path.join(tmp, `${name}-video.mp4`);
        const ctx = await browser.newContext({ viewport: f.viewport, deviceScaleFactor: f.scale });
        let enc;
        try {
          const page = await ctx.newPage();
          await page.goto(`${pathToFileURL(html).href}${f.query}`);
          await page.waitForFunction(() => window.__tourReady === true, null, { timeout: 30000 });

          enc = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
            '-vf', `scale=${f.size.replace('x', ':')}:flags=lanczos`,
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS), silent], { stdio: ['pipe', 'inherit', 'inherit'] });
          // If ffmpeg dies, stop feeding it instead of waiting for a 'drain' that never comes.
          let dead = false;
          const closed = new Promise((res) => enc.on('close', (code) => { dead = true; res(code); }));
          enc.on('error', () => { dead = true; });
          enc.stdin.on('error', () => { dead = true; });
          const gone = new Promise((res) => { enc.once('close', res); enc.once('error', res); enc.stdin.once('error', res); enc.stdin.once('close', res); });
          process.stdout.write(`Recording ${name} (${frames} frames) `);
          for (let k = 0; k < frames && !dead; k++) {
            await page.evaluate((t) => window.__tour.seek(t), k / FPS);
            const jpg = await page.screenshot({ type: 'jpeg', quality: 90 });
            if (dead) break;
            if (!enc.stdin.write(jpg)) await Promise.race([new Promise((res) => enc.stdin.once('drain', res)), gone]);
            if (k % 150 === 0) process.stdout.write('.');
          }
          if (!dead) enc.stdin.end();
          if ((await closed) !== 0) die('ffmpeg failed while encoding the picture');
          console.log(' done');
        } finally {
          if (enc && enc.exitCode === null && !enc.killed) enc.kill('SIGKILL');
          await ctx.close().catch(() => {});
        }

        runFfmpeg(['-i', silent, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', file]);
        written[name] = file;
        console.log(`Wrote ${path.relative(process.cwd(), file)}`);
      }
    } finally {
      await browser.close().catch(() => {});
    }

    if (args.gif) {
      const src = written.landscape || written.vertical;
      const gif = `${base}.gif`;
      runFfmpeg(['-t', '12', '-i', src, '-vf', `fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, '-an', gif]);
      console.log(`Wrote ${path.relative(process.cwd(), gif)}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Compare real paths: a skill folder installed as a symlink still counts as "run directly".
const isMain = () => { try { return import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href; } catch { return false; } };
if (process.argv[1] && isMain()) {
  try { await main(); }
  catch (e) {
    console.error(e instanceof ExportError ? `ERROR ${e.message}` : `ERROR export failed: ${String(e.message || e).split('\n')[0]}`);
    process.exitCode = 1;
  }
}
