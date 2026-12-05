#!/usr/bin/env node
// Record a rendered tour as a video you can post (MP4, optional GIF).
//
//   node export.mjs explain-repo/index.html [--out explain-repo/tour.mp4]
//        [--speed 1.6] [--size 1280x720] [--gif] [--chrome /path/to/chrome]
//
// Needs Playwright (npm i -D playwright-core is enough if Chrome is installed) and ffmpeg.
// The video is silent: narration is shown as highlighted captions on screen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from './story.mjs';

const args = parseArgs(process.argv.slice(2));
const html = path.resolve(args._[0] || 'explain-repo/index.html');
if (!fs.existsSync(html)) die(`not found: ${html} — run render.mjs first`);
const outPath = path.resolve(args.out || path.join(path.dirname(html), 'tour.mp4'));
const speed = parseFloat(args.speed || '1.6');
const [w, h] = String(args.size || '1280x720').split('x').map(Number);

function die(msg) { console.error(`ERROR ${msg}`); process.exit(1); }

let pw;
for (const name of ['playwright', 'playwright-core']) {
  try { pw = await import(name); break; } catch {}
}
if (!pw) die('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
const chromium = pw.chromium || pw.default?.chromium;

const chromeGuess = [
  args.chrome,
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean).find((p) => fs.existsSync(p));

const ff = spawnSync('ffmpeg', ['-version']);
if (ff.error) die('ffmpeg is required to encode the video (brew install ffmpeg / apt install ffmpeg / winget install ffmpeg)');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explain-repo-'));
let browser;
try {
  browser = await chromium.launch(chromeGuess ? { executablePath: chromeGuess } : {});
} catch (e) {
  die(`could not start a browser (${e.message.split('\n')[0]}). Try: npx playwright install chromium, or pass --chrome <path>`);
}
const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
await page.goto(`${pathToFileURL(html).href}?mute&record&speed=${speed}`);
await page.waitForTimeout(1500); // let the map draw itself in

// Chrome's screencast pushes a frame whenever the page repaints, with a timestamp.
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const file = path.join(tmp, `f${String(frames.length).padStart(6, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, t: metadata.timestamp });
  try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch {}
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: w, maxHeight: h, everyNthFrame: 1 });
const t0 = Date.now();
await page.evaluate(() => window.__tour.go(0, false) || document.getElementById('play').click());
process.stdout.write(`Recording ${path.basename(html)} at ${speed}x `);
const scenes = await page.evaluate(() => window.__tour.scenes);
let last = -1;
while (!(await page.evaluate(() => window.__tourDone === true))) {
  const cur = await page.evaluate(() => window.__tour.cur);
  if (cur !== last) { process.stdout.write(`${cur + 1}/${scenes} `); last = cur; }
  if (Date.now() - t0 > 20 * 60 * 1000) die('timed out after 20 minutes');
  await page.waitForTimeout(400);
}
await page.waitForTimeout(1500); // hold the final frame
await cdp.send('Page.stopScreencast');
await browser.close();
if (frames.length < 2) die('no frames captured');
const seconds = frames[frames.length - 1].t - frames[0].t + 1.5;
console.log(`\nCaptured ${frames.length} frames, ~${Math.round(seconds)}s`);

// variable frame timing -> ffmpeg concat list with per-frame durations
const list = frames.map((f, i) => {
  const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - f.t) : 1.5;
  return `file '${f.file.replace(/'/g, "'\\''")}'\nduration ${dur.toFixed(4)}`;
}).join('\n') + `\nfile '${frames[frames.length - 1].file}'\n`;
fs.writeFileSync(path.join(tmp, 'list.txt'), list);
const run = (a) => { const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...a], { stdio: 'inherit' }); if (r.status) die('ffmpeg failed'); };
run(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-vf', `fps=30,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x1c2624`,
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outPath]);
console.log(`Wrote ${path.relative(process.cwd(), outPath)}`);
if (seconds > 140) console.log(`Note: X allows 2:20 for most accounts. Try --speed ${(speed * seconds / 135).toFixed(1)} to fit.`);
if (args.gif) {
  const gif = outPath.replace(/\.mp4$/, '.gif');
  run(['-i', outPath, '-vf', `fps=8,scale=${Math.min(w, 960)}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, gif]);
  console.log(`Wrote ${path.relative(process.cwd(), gif)}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
