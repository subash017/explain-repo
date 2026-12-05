---
name: explain-repo
description: Turn any codebase into a narrated, animated, step-through explainer (a single offline HTML file) that shows how the project actually works — architecture map, one real flow traced end to end, and the real code at every step. Use when someone wants to understand, onboard onto, review or contribute to an unfamiliar repository ("explain this repo", "how does this codebase work", "walk me through X").
---

# explain-repo

You are producing a **guided tour of a codebase** for a developer who has never seen it.
The output is one self-contained HTML file: an animated architecture map on the left,
narrated scenes on the right, and the *real* source lines for every claim.

Accuracy is the product. A wrong explanation is worse than none. Every scene must be
anchored to code that the validator can find.

## Pipeline

Work in this order. Do not skip the validator.

1. **Read the repo** (budget: enough to explain it, not every file).
   - Start with `node <skill-dir>/scripts/scan.mjs --repo .` — languages, folder tree with
     sizes, manifests and run commands, likely entry points, and a symbol index with line
     numbers. Use `--symbols <file> ...` later to get exact lines for files you will cite.
   - README, then the entry points the scan found.
   - Find the 1–3 entry points a user actually runs (CLI, `main`, server start, `train.py`…).
   - Pick **one golden path**: the single most important flow (a request, a training step,
     a command). Trace it file by file, recording exact `file:start-end` ranges.
2. **Write `explain-repo/story.json`** in the target repo root, following
   `references/story-schema.md`. Read `references/writing-guide.md` first.
   - 5–8 components on the map. Fewer is better. Group files into components.
   - 6–10 scenes: 1 overview → golden path scenes in order → 1 "where to start" scene.
   - Every code ref has an `anchor`: a short string copied verbatim from inside that range.
3. **Validate**: `node <skill-dir>/scripts/validate.mjs explain-repo/story.json --repo .`
   Fix every error (missing files, out-of-range lines, anchors not found, unknown ids)
   and re-run until it prints `OK`. Never "fix" by deleting the anchor.
4. **Render**: `node <skill-dir>/scripts/render.mjs explain-repo/story.json --repo . --out explain-repo/index.html`
   The renderer embeds the real code lines from disk, so snippets can never drift from
   the source.
5. **Report** to the user: the path to `index.html`, the golden path in one line, and
   any parts of the repo you deliberately left out. Scenes can be linked directly with
   `index.html#scene-3`.
6. **Optional — video.** If the user wants something to post, run
   `node <skill-dir>/scripts/export.mjs explain-repo/index.html --speed 1.6` (needs Playwright
   and ffmpeg; it says what is missing). It writes a silent, captioned `tour.mp4`; add `--gif`
   for a GIF.

`<skill-dir>` is the directory containing this SKILL.md.
Requires only Node.js 18+. No npm install, no API keys.

## Guardrails

- Only claim what you read. If you infer something (e.g. "probably called by the scheduler"),
  say so in the narration ("looks like…") or leave it out.
- Narration is spoken aloud: short sentences, no markdown, no code symbols read out
  (say "the get batch function", not "`get_batch()`").
- 40–90 words of narration per scene. The whole tour should take 3–6 minutes.
- Line ranges ≤ 30 lines. Point at the lines that matter, not the whole file.
- Do not invent components that have no files.
- Large monorepos: explain one package/app and say so in the overview scene.
