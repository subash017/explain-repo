# explain-repo for business people — design

Date: 2026-12-17 · Status: awaiting owner approval

## Intent

explain-repo today makes a narrated tour of a codebase **for developers**: half of every
screen is source code, and the narration uses engineering words. The owner wants it to do
something different: let a **product manager, director or business professional who has
never written code** understand what a repository does and how it works, the way an
engineer would explain it to them in a meeting. It is not a code review and not developer
onboarding.

The tour has to be good enough to be shared: a polished page and a video **with a real
voice**. The current video is silent because the browser's speech voice cannot be recorded.

Why now: the repo has 0 stars and is about to be promoted on X, LinkedIn and Reddit. A tour
that anyone can watch and understand is the thing that gets shared.

## Audience

A PM, director, founder, sales or ops lead. Smart, busy, no programming knowledge. They
will watch once, maybe share it. They should never need to know a programming term.

After the tour they can answer:

1. **What is this?** What it does, in one sentence, and who it is for.
2. **How does it work?** The 4–7 main parts, in everyday words, and one real example
   followed from start to finish (e.g. "a customer places an order", "Shakespeare goes in,
   Shakespeare-ish text comes out").
3. **What does it rely on?** Outside services, data sources, paid APIs, databases, anything
   that has to be running or paid for. Only what the code actually shows.

(Owner's call: the third question was proposed by Claude and not objected to.)

## Goals

- Plain language throughout. No code on screen anywhere in the tour.
- Every part of the system has an icon, a plain name and one everyday sentence.
- One real example traced start to finish across the parts.
- A natural-sounding narrator voice, generated locally (Kokoro), heard on the page and
  baked into the MP4.
- Scenes paced by the voice: each scene lasts as long as its narration.
- **A whole tour runs about 2 minutes** (hard cap 2:15, so it always fits X's 2:20 limit).
  Owner's call.
- A polished, calm, modern look: one idea per screen, big captions, smooth animation.
- MP4 export with sound, 1080p, in landscape (16:9) and vertical (9:16), captions burned in.
- Stays accurate: the agent's claims are still checked against the code behind the scenes.

## Non-goals

- A developer mode or code view. The owner explicitly does not want one. The current
  developer tour is replaced, not kept alongside.
- Paid voice services or anything needing an API key or account.
- Background music (can come later; not part of this work).
- Languages other than English.
- Explaining more than one example flow per tour.

## Anti-goals (failure even if it "works")

- A viewer hits a word like "function", "endpoint", "tensor", "API", "commit" or a file
  name without it being explained in the same sentence. Unexplained jargon is a bug.
- The tour says something the code does not support. Plain language must not become
  made-up language.
- It needs an account, a key or a credit card to get a voice.
- The voice sounds robotic, or the video has no sound.
- A screen is crowded: more than one idea, or text a viewer can't read in the time the
  voice takes to say it.

## Constraints

- Agent Skill format, works in Claude Code, Codex, Cursor and other Agent Skills agents.
- Node.js 18+ is the only hard requirement for making the page. No Python.
- The page is still one self-contained offline HTML file (audio embedded). Target size
  under ~5 MB for a 7-scene tour.
- Voice: Kokoro via the `kokoro-js` npm package (ONNX, runs in Node). It downloads the
  model on first use (roughly 90–330 MB depending on precision). This is the one install
  step; the skill installs it into its own folder when needed (or a user cache folder if
  the skill folder is read-only). The agent **announces the download and carries on**
  without waiting for a yes, because the user asked for a voiced tour; this also works for
  agents running with nobody to answer. (Claude's call.)
- MP3 encoding for the page uses a pure-JavaScript encoder installed in the same one-time
  voice step, so the page never needs ffmpeg. (Claude's call.)
- If the voice cannot be generated (offline on first run, install fails), the page still
  renders with captions only and the browser's voice as a fallback, and the agent tells
  the user why there is no recorded voice.
- Video export still needs ffmpeg and Playwright with Chrome, as today.
- MIT licence; Kokoro weights are Apache-2.0, fine to use.

## Approaches considered

- **A. Rework explain-repo with a local voice (Kokoro).** Free, offline after the first
  download, no account; natural voice in page and video. Cost: first-run download and a
  few seconds per scene to generate. **Chosen by the owner.**
- B. Rework with a paid voice API (ElevenLabs, OpenAI). Best quality, but every user needs
  a key and pays per tour. Rejected: breaks "no keys, no account" and loses the PM audience.
- C. Keep the browser voice. Nothing to install, but robotic and cannot be recorded, so the
  video stays silent — the problem being fixed. Rejected.

Reworked in place (same repo, same name) rather than a new project; the repo has no users
to break yet.

## What the tour looks like

```
┌──────────────────────────────────────────────────────────┐
│  nanoGPT · teaches a computer to write like Shakespeare   │
│                                                           │
│      Where does the text come from?              3 / 7    │
│                                                           │
│    📚 ───────▶ 🧹 ───────▶ 🧠 ───────▶ ✍️                  │
│   Books      Cleanup     Learning    Writing              │
│              (glowing, a dot travels along the arrow)     │
│                                                           │
│   ┌─────────────────────────────────────────────────┐    │
│   │ Before it can learn anything, the project chops │    │
│   │ the plays into small pieces, like cutting a     │    │
│   │ book into flashcards.                           │    │
│   └─────────────────────────────────────────────────┘    │
│                                                           │
│   ●●●○○○○                              ◀  ▶ ⏸  🔊         │
└──────────────────────────────────────────────────────────┘
```

Scene structure (7 scenes typical, 5–9 allowed):

1. **What is this?** One sentence, who it's for, the whole map appears.
2. **The parts.** Each part lights up in turn with its everyday sentence.
3–5 (or more). **Follow one example.** One hop per scene; the dot travels the arrow.
6. **What it relies on.** Outside services and data appear as separate tiles around the
   map ("Needs a graphics card", "Downloads OpenAI's model from Hugging Face").
7. **In one sentence.** A recap line the viewer could repeat to their boss.

Page behaviour:
- Opens on a title card with a big Play button; audio starts on click (browsers block
  autoplay with sound).
- Captions are large (≥ 24 px), highlight word by word in time with the voice.
- Controls: play/pause, back/next, mute, a scene progress bar. Keyboard: ← → space m.
- Deep links `index.html#scene-3` keep working.
- Responsive: works on a phone screen.
- Light, clean palette by default.

## Writing rules for the agent (replace `references/writing-guide.md`)

- Write for a smart person who has never coded. Use everyday comparisons.
- Banned unless explained in the same sentence: function, class, API, endpoint, server,
  database, query, model (in the ML sense), token, tensor, deploy, repo, commit, branch,
  library, framework, file names, any identifier. The validator enforces a starter list
  (see Accuracy) and the agent self-checks the rest.
- Names of parts describe what they do for people ("Takes the order"), never file or
  folder names.
- 20–50 words of narration per scene, short sentences, one idea. **At most 280 words for
  the whole tour** (about 2 minutes at a calm pace). Bigger repos get simplified, not longer.
- The example is concrete and real for this repo, taken from its README, tests or sample
  data — not invented.
- "What it relies on" lists only things visible in the code or config (imports of outside
  services, environment variables for keys, docker services, download URLs). If unsure,
  say "looks like".

## Accuracy (kept behind the scenes)

Every component and every scene still carries **evidence**: file paths and line ranges
with a verbatim `anchor`, exactly as today. The validator checks them as today. The
renderer no longer shows them on screen. They stay in `story.json`, so anyone can audit
the tour.

New validator checks:
- narration 20–50 words per scene and ≤ 280 words in total; title ≤ 40 chars; label ≤ 16 chars
- every component has an `icon` (one emoji) and a `plain` sentence ≤ 80 chars
- every scene has ≥ 1 evidence ref
- a jargon list: words from the banned list fail validation unless the same sentence
  contains an explanation marker the agent adds (`— that is, …` or a parenthesis). Kept
  simple; it catches the obvious slips.
- at least one scene of kind `relies_on` and one `example` scene

## story.json changes

- `components[]`: add `icon`, `plain`; `files` stays (evidence); drop `blurb`.
- `scenes[]`: add `kind` (`what | parts | example | relies_on | recap`); rename `code` to
  `evidence` (same fields: file, lines, anchor; `note` dropped).
- `relies_on[]` (new, top level): `{ icon, label, plain, evidence[] }` tiles shown in the
  relies-on scene.
- `start_here` removed (developer feature).
- `repo.tagline` becomes the plain one-line answer to "what is this?".

## Voice

- A new script `scripts/voice.mjs` reads `story.json`, generates one WAV/MP3 per scene
  with Kokoro, and writes word timings for caption highlighting.
- Default voice: one warm, neutral English Kokoro voice (builder picks after listening to
  a few); `--voice` flag to change it.
- Audio is embedded in `index.html` (base64 MP3) so the page stays one offline file.
- Scene length = audio length + a short pause.

## Video

- `export.mjs` records with sound: it plays the embedded audio in the recording and muxes
  the same per-scene audio into the MP4 with ffmpeg, aligned to scene start times.
- `--format landscape|vertical|both` (default both): 1920×1080 and 1080×1920. The vertical
  layout stacks map above captions.
- Creates the output folder if missing (current bug).
- If the page has no recorded voice, export refuses with a clear message instead of making
  a silent video. (Claude's call.)
- No speed flag needed; pacing comes from the voice. If the recorded audio still runs over
  2:15, export warns and suggests which scene to shorten.

## Examples and README

- Regenerate the three example tours (nanoGPT, micrograd, Opik Python SDK) in the new
  style, with audio, and republish them on GitHub Pages.
- Rewrite the README for the new audience and pitch ("Hand your PM a 2-minute tour of any
  repo"), new demo video with sound, new GIF.
- Update `SKILL.md` description so agents trigger it for "explain this repo to my
  manager / a non-technical person / in plain English" as well as "explain this repo".

## Left to the builder

- Exact visual design (palette, fonts, animation timing) within the sketch above.
- Which Kokoro voice and precision to default to.
- How word timings are derived (from Kokoro output or estimated per word).
- Layout algorithm for 4–7 parts plus relies-on tiles.
- Test structure; keep `node --test` with no install for everything except voice/video.
