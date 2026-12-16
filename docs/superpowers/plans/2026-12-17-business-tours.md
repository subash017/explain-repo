# Business-audience tours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn explain-repo into a tool that explains any repo to non-coders (PMs, directors) as a ~2-minute, voiced, plain-English tour page and an MP4 with sound.

**Architecture:** The agent still writes `explain-repo/story.json`, now in a business format whose claims carry hidden code evidence that `validate.mjs` checks. A new `voice.mjs` turns each scene's narration into MP3 with Kokoro (local, cached by narration hash) and writes `explain-repo/voice.json`. `render.mjs` embeds story + voice into a redesigned single HTML page with no code on screen; `export.mjs` records that page silently and muxes the same per-scene MP3s into 16:9 and 9:16 MP4s.

**Tech Stack:** Node.js 18+ (ESM, `node:test`), zero runtime deps for validate/render; `kokoro-js` + `@breezystack/lamejs` installed on demand for voice; Playwright (`playwright-core` + Chrome) and ffmpeg for export.

**Spec:** `docs/superpowers/specs/2026-12-17-business-tours-design.md`

## Global Constraints

- Node.js 18+ is the only hard requirement for validate and render. No Python anywhere.
- Validate/render/tests stay zero-dependency: `node --test` must pass on Node 18/20/22 with no `npm install` (CI matrix unchanged). Voice and video tests that need Kokoro/Chrome/ffmpeg are skipped unless `EXPLAIN_REPO_E2E=1`.
- No code, file names or identifiers are shown anywhere on the page or in the video.
- Narration: 20–50 words per scene, ≤ 280 words in total. Title ≤ 40 chars. Component label ≤ 16 chars. `plain` ≤ 80 chars. 5–9 scenes.
- A whole tour runs about 2 minutes; hard cap 2:15 (135 s) of audio including pauses.
- No API keys, accounts or paid services. Voice is Kokoro (`onnx-community/Kokoro-82M-v1.0-ONNX`), dtype `q8` default.
- The voice install announces itself and proceeds without asking; on failure, everything still renders captions-only with the browser voice as fallback.
- One self-contained offline HTML file, target < 5 MB for a 7-scene tour.
- Export refuses to make a silent video. It creates the output folder if missing.
- Caption text ≥ 24 px; captions highlight word by word; controls: play/pause, back/next, mute, progress; keys ← → space m; deep links `#scene-N`; works on a phone.
- English only. No background music. No developer mode, no `start_here`.

## Review Focus

1. **Narration edited after the voice was made** → render must not play stale audio for that scene; it falls back to the browser voice for that scene and warns. (Task 4)
2. **Re-running voice after changing one scene** → only that scene is regenerated; others reuse cached MP3. (Task 3)
3. **No network / Kokoro install fails** → `voice.mjs` exits 1 with a one-line reason; `render.mjs` still produces a working captions-only page. (Tasks 3, 4)
4. **Narration containing `&`, `<`, quotes, `</script>`** → page renders it as text and does not break. (Task 4)
5. **Audio total over 2:15** → validate warns from word count before voicing; export warns with the longest scene named. (Tasks 1, 5)

---

## File Structure

- `scripts/story.mjs` (modify) — load/parse/validate the v2 story format. Owns all story rules.
- `scripts/jargon.mjs` (create) — banned-word list and `findJargon(text)`. Used by story.mjs.
- `scripts/voice.mjs` (create) — CLI + pure helpers: plan what to voice, word timings, Kokoro install/synthesis, MP3 encoding, writes `voice.json`.
- `scripts/timeline.mjs` (create) — scene start times from voice data; shared by template (inlined via render) and export.
- `scripts/render.mjs` (modify) — validate, merge voice, embed into template. Layout code kept.
- `scripts/template.html` (rewrite) — the business page.
- `scripts/export.mjs` (modify) — record + mux audio, landscape/vertical.
- `scripts/scan.mjs` (modify) — add an "outside services" hint section.
- `references/story-schema.md`, `references/writing-guide.md`, `SKILL.md`, `README.md` (rewrite).
- `test/fixture/story.json` (rewrite), `test/explain-repo.test.mjs` (rewrite), `test/voice.test.mjs`, `test/export.test.mjs` (create).
- `examples/{nanoGPT,micrograd,opik-python-sdk}/` (regenerate), `docs/demo.gif`, `docs/demo.mp4` (regenerate).

---

### Task 1: Story format v2 and validator

**Files:**
- Modify: `scripts/story.mjs`, `scripts/validate.mjs`
- Rewrite: `test/fixture/story.json`, `test/explain-repo.test.mjs` (validator tests)

**Interfaces:**
- Produces: `validateStory(story, repoDir) -> { errors: string[], warnings: string[], stats: { scenes, components, words, seconds } }` where `seconds = Math.round(words / 2.3 + scenes * 0.8)` (≈138 wpm plus 0.8 s pause per scene).
- Produces: `SCENE_KINDS = ['what','parts','example','relies_on','recap']`, `LIMITS = { sceneMin: 20, sceneMax: 50, totalMax: 280, title: 40, label: 16, plain: 80, scenesMin: 5, scenesMax: 9, maxSeconds: 135 }` exported from story.mjs.
- Story v2 shape (copy into story-schema.md in Task 6):
  - `repo { name, tagline, url?, ref? }`
  - `components[] { id, label, icon, plain, files[], kind? }` (`blurb` removed; `kind` now only `core|external`)
  - `edges[] { id, from, to, label? }`
  - `relies_on[] { icon, label, plain, evidence[] }` (≥ 1 required)
  - `scenes[] { id, kind, title, narration, focus?, flow?, evidence[] }` with `evidence[] { file, lines:[a,b], anchor }` (≥ 1 per scene; same checks as old `code`).

- [ ] **Step 1: Rewrite the fixture** `test/fixture/story.json` in v2 format against `test/fixture/src/app.py` and `store.py`: 3 components (icons, plain sentences), 2 edges, 1 `relies_on` tile, 5 scenes with kinds `what, parts, example, relies_on, recap`, each 20–50 words, total ≤ 280, every scene with ≥ 1 valid evidence ref.

- [ ] **Step 2: Write failing tests** in `test/explain-repo.test.mjs` (keep the existing file/anchor/range/escape/unknown-id tests, retargeted from `code` to `evidence`), plus:

```js
test('the v2 fixture is valid', () => {
  const { errors, stats } = validateStory(load(), repo);
  assert.deepEqual(errors, []);
  assert.equal(stats.scenes, 5);
  assert.ok(stats.seconds <= 135);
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
});
test('start_here and code are rejected as developer-only fields', () => {
  const e = errorsOf((s) => { s.start_here = []; s.scenes[0].code = []; });
  assert.match(e, /start_here.*no longer supported/); assert.match(e, /code.*use "evidence"/);
});
test('labels over 16 and titles over 40 chars are errors', () => {
  const e = errorsOf((s) => { s.components[0].label = 'x'.repeat(17); s.scenes[0].title = 'x'.repeat(41); });
  assert.match(e, /label.*16/); assert.match(e, /title.*40/);
});
```

- [ ] **Step 3: Run** `node --test test/explain-repo.test.mjs` — Expected: the new tests FAIL.

- [ ] **Step 4: Implement** the v2 rules in `validateStory` (limits are errors, not warnings; share one `checkEvidence(where, ref)` helper for scenes and relies_on); export `SCENE_KINDS`, `LIMITS`. Warn (not error) when `stats.seconds > LIMITS.maxSeconds` with text `~Ns of narration — over the 2:15 cap, shorten the longest scene ("<id>")`. Update `validate.mjs` success line to `OK — N parts, N scenes, N words, ~M:SS`.

- [ ] **Step 5: Run** `node --test` — Expected: all PASS.

- [ ] **Step 6: Commit** `git commit -m "story v2: business format, evidence, word and length limits"`

---

### Task 2: Jargon check

**Files:**
- Create: `scripts/jargon.mjs`
- Modify: `scripts/story.mjs` (call it for every narration, title, label, plain, tagline)
- Test: `test/explain-repo.test.mjs`

**Interfaces:**
- Produces: `findJargon(text: string) -> string[]` — banned words found in sentences that do not also contain an explanation (`—` followed by "that is"/"which", or a parenthesis). Case-insensitive, whole words, plural/`-s`/`-ing` forms.
- `BANNED` starter list (exact): function, class, method, API, endpoint, server, database, query, token, tensor, deploy, deployment, repo, repository, commit, branch, library, framework, module, script, variable, parameter, JSON, SDK, CLI, runtime, compile, backend, frontend, async, decorator, gradient, embedding, regex. Also any `snake_case`, `camelCase` or `word.ext` file-name-like string, always banned (no explanation escape).
- validateStory adds error `"<where>: jargon "<word>" — explain it in the same sentence or say it plainly"`.

- [ ] **Step 1: Write failing tests**

```js
import { findJargon } from '../scripts/jargon.mjs';
test('jargon is flagged', () => {
  assert.deepEqual(findJargon('It calls an API to fetch prices.'), ['API']);
  assert.deepEqual(findJargon('The server restarts.'), ['server']);
});
test('jargon explained in the same sentence passes', () => {
  assert.deepEqual(findJargon('It asks an API (a service other programs can talk to) for prices.'), []);
  assert.deepEqual(findJargon('It uses a database — that is, a filing cabinet for data.'), []);
});
test('file and code names are always flagged', () => {
  assert.deepEqual(findJargon('Everything starts in train.py.'), ['train.py']);
  assert.deepEqual(findJargon('It calls get_batch every step.'), ['get_batch']);
  assert.deepEqual(findJargon('The trackEvent helper (a small helper) logs it.'), ['trackEvent']);
});
test('ordinary words that contain banned words are fine', () => {
  assert.deepEqual(findJargon('A classic, classy, functional office.'), []);
});
test('validator reports jargon with its location', () => {
  assert.match(errorsOf((s) => { s.scenes[0].narration += ' It uses a tensor.'; }), /scenes\[0\].*jargon "tensor"/);
});
```

- [ ] **Step 2: Run** `node --test` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `findJargon` in `scripts/jargon.mjs` (split on sentence ends `.!?`; check each sentence) and wire it into `validateStory`.
- [ ] **Step 4: Run** `node --test` — Expected: PASS. The fixture from Task 1 must still be clean; reword it if not.
- [ ] **Step 5: Commit** `git commit -m "jargon check for plain-language tours"`

---

### Task 3: Voice generation

**Files:**
- Create: `scripts/voice.mjs`, `test/voice.test.mjs`

**Interfaces:**
- Consumes: `loadStory`, `parseArgs` (story.mjs).
- Produces (pure, exported):
  - `narrationHash(voiceId: string, text: string) -> string` — sha256 hex, first 16 chars.
  - `planVoice(story, existing: VoiceFile|null, voiceId) -> { reuse: string[], make: string[] }` (scene ids).
  - `wordTimings(text: string, durationSec: number) -> { w: string, t: number }[]` — start time of each word, proportional to word length in letters + 2 (so short words still take time), first word at 0.15 s, last word starts ≤ duration − 0.2.
- Produces (I/O):
  - CLI: `node voice.mjs explain-repo/story.json [--voice af_heart] [--dtype q8] [--out explain-repo/voice.json]`. Exit 0 on success; exit 1 with one line `ERROR voice: <reason> — the tour will render with captions only` on failure.
  - `voice.json` (`VoiceFile`): `{ version: 1, voice: "af_heart", sampleRate: 24000, scenes: { [sceneId]: { hash, duration, mp3: "<base64>", words: [{w,t}] } } }`.
  - `ensureVoiceDeps() -> Promise<{ KokoroTTS, Mp3Encoder }>` — imports from `<skill-dir>/.voice/node_modules`, falling back to `~/.cache/explain-repo/voice/node_modules` if the skill dir is not writable; if missing, prints `Installing the narrator voice (one time, about 100 MB)…` and runs `npm install --no-save --prefix <dir> kokoro-js@^1.2.1 @breezystack/lamejs@^1.2.7`.
- MP3: mono, 24 kHz, 64 kbps CBR via lamejs (`Float32` → `Int16`).
- Default voice `af_heart`; builder may change the default after listening (spec leaves this to the builder), and records the choice in SKILL.md.

- [ ] **Step 1: Write failing tests** (`test/voice.test.mjs`, no Kokoro needed):

```js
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
test('word timings are ordered and fit the clip', () => {
  const t = wordTimings('Before it learns anything it chops the plays into pieces', 4);
  assert.equal(t.length, 10); assert.equal(t[0].t, 0.15);
  t.slice(1).forEach((x, i) => assert.ok(x.t > t[i].t));
  assert.ok(t.at(-1).t <= 3.8);
});
test('a failed install exits 1 with a captions-only message', () => {
  const r = spawnSync('node', [path.join(scripts, 'voice.mjs'), path.join(repo, 'story.json')], { env: { ...process.env, EXPLAIN_REPO_VOICE_DIR: '/nonexistent/readonly', npm_config_offline: 'true' }, encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stderr + r.stdout, /captions only/);
});
test('real Kokoro voice', { skip: !process.env.EXPLAIN_REPO_E2E }, () => {
  // runs voice.mjs on the fixture into a temp file; asserts every scene has duration > 1 and mp3 decodes (starts with ID3 or 0xFFF sync)
});
```

`EXPLAIN_REPO_VOICE_DIR` overrides the install dir (used by tests and read-only setups).

- [ ] **Step 2: Run** `node --test test/voice.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `scripts/voice.mjs` per Interfaces. Synthesize scenes sequentially; print `voice  <id>  <duration>s` per scene and a final `OK — N scenes voiced (M reused), total M:SS`; warn if total + 0.8 s × scenes > 135 s.
- [ ] **Step 4: Run** `node --test` — Expected: PASS (E2E skipped).
- [ ] **Step 5: Run E2E** where huggingface.co is reachable: `EXPLAIN_REPO_E2E=1 node --test test/voice.test.mjs` — Expected: PASS; listen to one scene MP3 and pick the default voice.
- [ ] **Step 6: Commit** `git commit -m "voice.mjs: local Kokoro narration with caching"`

---

### Task 4: Timeline, render and the new page

**Files:**
- Create: `scripts/timeline.mjs`
- Modify: `scripts/render.mjs`
- Rewrite: `scripts/template.html`
- Test: `test/explain-repo.test.mjs` (render tests)

**Interfaces:**
- Produces: `timeline(scenes: {id, narration}[], voice: VoiceFile|null, pause = 0.8) -> { id, start, duration, audio: boolean }[]` — duration = voiced duration if the scene's hash matches, else `words / 2.3`; `start` cumulative including the pause. Exported from `timeline.mjs` and inlined into the page by render (read file text, strip `export`).
- render CLI: `node render.mjs explain-repo/story.json [--repo .] [--voice explain-repo/voice.json] [--out explain-repo/index.html]`. `--voice` defaults to `voice.json` next to the story; missing file → captions-only, prints `note  no voice.json — captions only (run voice.mjs for a narrator)`. Stale scene → `warn  scene "<id>": narration changed since it was voiced — re-run voice.mjs`, and that scene's audio is dropped.
- Page data (embedded JSON): `{ repo, components, edges, relies_on, scenes: [{id, kind, title, narration, focus, flow}], layout, timeline, audio: { [sceneId]: base64 }, words: { [sceneId]: [{w,t}] } }`. Evidence is **not** embedded.
- Page API (for export): `window.__tour = { go(i), play(), pause(), get cur(), scenes, timeline, done }`; query params `?record` (hide controls, no autoplay block, mute output) and `?layout=vertical` (force portrait layout). `window.__tourReady = true` once fonts and first scene are drawn.
- Page design (spec sketch): title card with repo name, tagline, big Play; map of icon + label tiles with the focused ones lit and a dot travelling the `flow` edges; relies_on tiles appear around the map in the relies_on scene; recap scene shows the tagline-style sentence large. Captions box ≥ 24 px, word-by-word highlight from `words` (or estimated with `wordTimings` logic when no audio). Light palette, system font stack. Below 700 px width or `?layout=vertical`: map above captions, full width. Browser `speechSynthesis` only for scenes with `audio: false`.

- [ ] **Step 1: Write failing tests**

```js
test('render shows no code, file names or anchors', () => {
  const html = renderFixture(); // helper: runs render.mjs into a temp file, returns html
  for (const f of ['app.py', 'store.py', 'def ']) assert.ok(!html.includes(f), f);
});
test('render embeds voice audio and word timings when voice.json matches', () => {
  const html = renderFixture({ voice: fakeVoice() }); // fakeVoice: hashes from narrationHash, tiny base64 mp3 stub
  assert.match(html, /"audio":\{"[a-z]/); assert.match(html, /"words":\{/);
});
test('a scene edited after voicing loses its audio and warns', () => {
  const { html, stdout } = renderFixture({ voice: fakeVoice({ staleScene: 'parts' }), withStdout: true });
  assert.match(stdout, /scene "parts": narration changed/);
  assert.ok(!JSON.parse(extractData(html)).audio.parts);
});
test('no voice.json renders captions-only with a note', () => {
  const { stdout } = renderFixture({ withStdout: true });
  assert.match(stdout, /captions only/);
});
test('narration with & < quotes and </script> renders safely', () => {
  const html = renderFixture({ mutate: (s) => { s.scenes[0].narration += ' Tom & Jerry say "hi" </script><b>'; } });
  assert.ok(!html.includes('</script><b>'));
  assert.match(JSON.parse(extractData(html)).scenes[0].narration, /Tom & Jerry say "hi" <\/script><b>$/);
});
test('timeline uses voiced durations and estimates the rest', () => {
  const t = timeline([{ id: 'a', narration: 'w '.repeat(23) }, { id: 'b', narration: 'w '.repeat(23) }], { voice: 'af_heart', scenes: { a: { hash: narrationHash('af_heart', 'w '.repeat(23)), duration: 7 } } });
  assert.deepEqual(t.map((x) => [x.start, x.duration, x.audio]), [[0, 7, true], [7.8, 10, false]]);
});
```

(The narration-in-the-test strings must be whatever the hash uses: hash the exact `scene.narration` string, untrimmed.)

- [ ] **Step 2: Run** `node --test` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** `timeline.mjs`, update `render.mjs` (keep the existing rank/order layout code; drop code embedding and `start_here`), and write the new `template.html`.
- [ ] **Step 4: Run** `node --test` — Expected: PASS.
- [ ] **Step 5: Look at it.** Render the fixture with a voice (E2E machine) and without; open both in a browser at 1440×900 and 390×844. Check: title card, Play starts audio, captions highlight in time, dot travels, relies_on tiles appear, deep link `#scene-3` opens scene 3, keys work, nothing overflows on the phone size.
- [ ] **Step 6: Commit** `git commit -m "business tour page: icons, voice, captions, no code on screen"`

---

### Task 5: Video export with sound

**Files:**
- Modify: `scripts/export.mjs`
- Create: `test/export.test.mjs`

**Interfaces:**
- Consumes: `timeline` (Task 4), page API `window.__tour`, `?record`, `?layout=vertical`, embedded `audio`.
- CLI: `node export.mjs explain-repo/index.html [--format landscape|vertical|both] [--out explain-repo/tour.mp4] [--gif] [--chrome <path>]`. Default `both` → `tour.mp4` (1920×1080) and `tour-vertical.mp4` (1080×1920). `--speed` removed.
- Produces (pure, exported): `audioMixArgs(timeline, mp3Paths: {[id]: string}, outWav) -> string[]` — ffmpeg args placing each scene's MP3 at `start` with `adelay`, mixed with `amix=inputs=N:normalize=0`, 24 kHz mono.
- Behaviour: read embedded data from the HTML; if any scene lacks audio → exit 1 `ERROR no recorded voice for scene(s) <ids> — run voice.mjs and render.mjs first (explain-repo will not make a silent video)`. Record each format by stepping the page clock in `?record` mode (screencast as today), encode H.264 `-preset veryfast -crf 20 -pix_fmt yuv420p`, mux AAC 128k audio from `audioMixArgs`, `-shortest`. `fs.mkdirSync(dirname(out), {recursive:true})` before writing. Warn if duration > 135 s naming the longest scene.

- [ ] **Step 1: Write failing tests**

```js
test('export refuses a page with no voice', () => {
  const html = renderFixtureToFile(); // captions-only
  const r = spawnSync('node', [path.join(scripts, 'export.mjs'), html], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stderr + r.stdout, /will not make a silent video/);
});
test('audio is placed at each scene start', () => {
  const a = audioMixArgs([{ id: 'a', start: 0 }, { id: 'b', start: 7.8 }], { a: 'a.mp3', b: 'b.mp3' }, 'out.wav').join(' ');
  assert.match(a, /adelay=0\|0/); assert.match(a, /adelay=7800\|7800/); assert.match(a, /amix=inputs=2:normalize=0/);
});
test('real export has sound and fits 2:15', { skip: !process.env.EXPLAIN_REPO_E2E }, () => {
  // voice + render + export the fixture into a temp dir that does not exist yet;
  // ffprobe both files: one video + one audio stream each; 1920x1080 and 1080x1920; duration <= 135
});
```

- [ ] **Step 2: Run** `node --test test/export.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `node --test` (and the E2E test on a machine with Chrome, ffmpeg and the voice) — Expected: PASS.
- [ ] **Step 5: Look at it.** Pull 4 stills from each MP4 (`ffmpeg -ss T -i tour.mp4 -frames:v 1`) and listen to the first 20 s: voice in sync with highlighted words, vertical layout readable.
- [ ] **Step 6: Commit** `git commit -m "export: MP4 with narration, landscape and vertical"`

---

### Task 6: Agent instructions and docs

**Files:**
- Rewrite: `SKILL.md`, `references/writing-guide.md`, `references/story-schema.md`, `README.md`
- Modify: `scripts/scan.mjs`

**Interfaces:**
- Consumes: v2 schema (Task 1), jargon rules (Task 2), CLIs from Tasks 3–5.
- `scan.mjs` adds an `Outside services` section listing evidence candidates for `relies_on`: env var names containing KEY/TOKEN/URL/SECRET, docker-compose services, hosts in `https://` URLs found in code, and well-known SDK imports (openai, anthropic, boto3, stripe, google.cloud, firebase, supabase, redis, psycopg, pymongo, requests to external hosts, huggingface_hub, torch.cuda) with file:line.

- [ ] **Step 1: Failing test** — `scan.mjs --repo test/fixture` output contains `Outside services` and the fixture's one service with `store.py:<line>`. (Add a line to `test/fixture/src/store.py` that reads `os.environ["STORE_URL"]` if it has none, and update fixture evidence line numbers.)
- [ ] **Step 2: Implement** the scan section; run `node --test` — PASS.
- [ ] **Step 3: Rewrite `SKILL.md`**: description triggers on "explain this repo", "explain this repo to my manager / PM / a non-technical person", "in plain English", "what does this project do". Audience = smart non-coder. Pipeline: scan → read → write story.json (read writing-guide first) → validate until OK → `voice.mjs` (announce one-time download, do not wait; on failure continue) → render → report (path, the example traced, what was left out, whether it has a voice) → optional export. Guardrails from spec "Writing rules" verbatim in substance; scene plan: what, parts, example ×2–3, relies_on, recap.
- [ ] **Step 4: Rewrite `writing-guide.md`** from the spec's "Writing rules" and "What the tour looks like" sections, with one good and one bad narration example for each scene kind (use nanoGPT).
- [ ] **Step 5: Rewrite `story-schema.md`** with the v2 shape and validation rules from Task 1 and 2.
- [ ] **Step 6: Rewrite `README.md`**: pitch "Hand your PM a 2-minute tour of any repo", demo video (from Task 7), install (unchanged commands), use, what you get, how accuracy is kept (evidence checked behind the scenes), requirements (Node 18; first voice run downloads ~100 MB; video needs ffmpeg + Chrome), examples table, roadmap (background music, other languages, PR tours), MIT.
- [ ] **Step 7: Commit** `git commit -m "docs and agent instructions for business tours"`

---

### Task 7: Regenerate the examples and demo

**Files:**
- Regenerate: `examples/nanoGPT/*`, `examples/micrograd/*`, `examples/opik-python-sdk/*`, `docs/demo.mp4`, `docs/demo.gif`, `docs/screenshot.png`

**Interfaces:**
- Consumes: everything above. Each example folder holds `story.json`, `voice.json`, `index.html`; demo video is the nanoGPT landscape export.

- [ ] **Step 1:** Clone karpathy/nanoGPT, karpathy/micrograd, comet-ml/opik (Python SDK under `sdks/python`) to a scratch dir. Following SKILL.md exactly as an agent would, write each `story.json`; `validate.mjs` must print OK with no jargon errors and ≤ 135 s.
- [ ] **Step 2:** `voice.mjs`, `render.mjs`, `export.mjs --format both` for each.
- [ ] **Step 3: Non-coder read-through.** Dispatch a fresh subagent told it is a product director who has never coded; give it only each tour's narration text in order; ask what each project does, how it works, and what it relies on, and to list any word it didn't understand. Fix every listed word and any wrong answer, re-voice, re-render.
- [ ] **Step 4:** Copy nanoGPT `tour.mp4` to `docs/demo.mp4`, make `docs/demo.gif` (first 12 s, 960 px, 12 fps), screenshot scene 3 to `docs/screenshot.png`. Check every file size: each `index.html` < 5 MB.
- [ ] **Step 5: Commit** `git commit -m "examples: business tours with narration"`

---

### Task 8: Final verification

- [ ] `node --test` on Node 18 and 22 — all pass, E2E skipped.
- [ ] `EXPLAIN_REPO_E2E=1 node --test` on the voice-capable machine — all pass.
- [ ] Fresh-agent run: in a scratch copy of a repo not used above (e.g. `pallets/click` or `tiangolo/fastapi` docs example app), invoke the skill end to end from SKILL.md alone; result validates, is voiced, ≤ 2:15, and the non-coder subagent check from Task 7 Step 3 passes.
- [ ] `ffprobe` every MP4: one audio stream, duration ≤ 135 s.
- [ ] Open the three published pages on a phone-size viewport: Play works with sound.
