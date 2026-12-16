---
name: explain-repo
description: Turn any codebase into a ~2-minute, voiced, plain-English tour (one offline HTML page, optional MP4) that a product manager, director or other non-coder can follow — what it is, its main parts, one real example traced start to finish, and what it relies on, with no code on screen. Use when someone says "explain this repo", "explain this repo to my manager / PM / a non-technical person", "explain it in plain English", "what does this project do", or wants a shareable walkthrough of a project.
---

# explain-repo

You are making a **2-minute guided tour of a codebase for a smart person who has never
coded**: a PM, director, founder, sales or ops lead. It is not a code review and not
developer onboarding. After watching, they can say what the project is, how it works (its
main parts and one real example), and what it relies on.

The output is one offline HTML page with a narrator voice, big captions and an animated
map, and optionally an MP4. No code, file names or identifiers appear on screen. Every
claim still carries hidden evidence that the validator checks against the code. Accuracy
is the product: a wrong explanation is worse than none.

## Pipeline

`<skill-dir>` is the directory containing this SKILL.md. Run commands from the target repo root.

1. **Scan:** `node <skill-dir>/scripts/scan.mjs --repo .` — languages, folder tree, run
   commands, entry points, symbols with line numbers, and **Outside services** (settings
   for keys and web addresses, docker services, outside-service packages, web hosts,
   graphics card use) with file:line. Use `--symbols <file> ...` for exact lines later.
2. **Read:** README, then the entry points. Pick **one real example** from the README,
   tests or sample data and trace it through the code. Check each outside service the
   scan listed.
3. **Write `explain-repo/story.json`.** Read `references/writing-guide.md` first; the
   format is `references/story-schema.md`. Scene plan (5–9 scenes, 7 typical):
   `what` → `parts` → `example` ×2–3 (one step each) → `relies_on` → `recap`.
4. **Validate:** `node <skill-dir>/scripts/validate.mjs explain-repo/story.json --repo .`
   Fix every error and re-run until it prints `OK`. Never "fix" by deleting evidence or
   weakening an anchor. Rewrite jargon in plain words.
5. **Voice:** `node <skill-dir>/scripts/voice.mjs explain-repo/story.json`
   The first run installs the narrator (Kokoro, runs locally, a few hundred MB, one time).
   Say it's downloading the narrator voice, then run it — don't ask permission. The first
   run can take several minutes: run it with a long timeout (10 minutes) or in the
   background. If it is cut off, run it again; finished scenes are kept. Later runs
   re-voice only scenes whose narration changed. The default voice is `af_heart`; change
   it with `--voice <id>`. If it fails (offline, install error), it prints a short reason:
   keep going. The page will use captions and the browser's voice instead.
6. **Render:** `node <skill-dir>/scripts/render.mjs explain-repo/story.json --repo . --out explain-repo/index.html`
   It validates again and embeds `explain-repo/voice.json` if present. If you edited
   narration after voicing, run voice.mjs again first, or those scenes lose the recorded voice.
7. **Report** to the user: the path to `index.html`, the example you traced (one line),
   what you left out, and whether it has a recorded voice (if not, why). Scenes link
   directly with `index.html#scene-3`.
8. **Optional — video.** If they want something to post or send:
   `node <skill-dir>/scripts/export.mjs explain-repo/index.html`
   writes `explain-repo/tour.mp4` (16:9) and `tour-vertical.mp4` (9:16) with sound.
   `--format landscape|vertical`, `--gif` for a GIF. It takes a few minutes per format:
   run it with a long timeout (10 minutes) or in the background. Needs ffmpeg and
   Playwright. Playwright is found next to the skill, in the current folder, or in the
   skill's own tools folder; if it is missing, export prints the exact command to run
   once (`npm install --prefix <tools folder> playwright-core`; it uses the installed
   Chrome, or also run `npx playwright install chromium`). It refuses to make a silent
   video, so step 5 must have worked.

Requires Node.js 18+. No API keys, no account.

## Guardrails

- **Plain words.** Write for a smart non-coder. Everyday comparisons. No file names,
  folder names or names from the code anywhere a viewer sees them.
- **Banned unless explained in the same sentence:** function, class, API, endpoint,
  server, database, query, model (AI sense), token, tensor, deploy, repo, commit, branch,
  library, framework, and the rest of the list in the writing guide. The validator
  catches the obvious ones; check the rest yourself.
- **Parts are named for what they do for people** ("Takes the order"), label ≤ 16
  characters, one emoji icon, one everyday sentence ≤ 80 characters. 4–7 parts.
- **Length:** 20–50 words per scene, at most 280 words in total (about 2 minutes, hard
  cap 2:15). Bigger repos get simplified, not longer.
- **The example is real:** from the README, tests or sample data. Never invented.
- **relies_on lists only what the code or config shows.** If unsure, say "looks like".
  If it relies on nothing outside itself, say that.
- **Only claim what you read.** Plain language must not become made-up language.
- Large monorepos: explain one app or package and say so in the `what` scene.
