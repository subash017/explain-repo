<div align="center">

# explain-repo

**Your coding agent gives you a narrated, animated tour of any codebase.**

[![ci](https://github.com/subash017/explain-repo/actions/workflows/ci.yml/badge.svg)](https://github.com/subash017/explain-repo/actions/workflows/ci.yml) ![zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen) ![license MIT](https://img.shields.io/badge/license-MIT-blue)

One command → one offline HTML file: an architecture map, one real flow traced end to end,
and the actual source lines behind every sentence.

No API keys. No account. No upload. It runs inside the agent you already use.

![explain-repo walking through nanoGPT](docs/demo.gif)

[**▶ Watch the nanoGPT tour**](https://subash017.github.io/explain-repo/examples/nanoGPT/) · [Install](#install) · [How it works](#how-it-works)

</div>

---

## Why

Opening an unfamiliar repo is still the slowest part of contributing to open source.
READMEs tell you how to *install* a project, not how it *works*. Chatting with an agent
helps, but the answer scrolls away and nobody else can reuse it.

`explain-repo` makes your agent do what a senior engineer does on your first day:
draw the boxes, walk one request through them, and point at the exact lines.

## What you get

- 🗺️ **An architecture map** with 4–8 components. Nobody needs 40 boxes.
- 🎬 **A step-through tour** of one golden path, with an animated flow along each edge as you go.
- 🔊 **Narration** read aloud by your browser's built-in voice, with words highlighted as they're spoken. You can mute it.
- 📌 **The real code.** Snippets are pulled from disk at render time, with links to the exact lines on GitHub.
- ✅ **Checked against the code.** Every code reference carries an *anchor*, a verbatim string that must appear in that line range. If the agent gets a line number wrong, the build fails instead of shipping a wrong explanation.
- 🚪 **A "Start here" screen** with the best entry points for a first contribution.
- 📦 **One self-contained HTML file.** It works offline. Commit it, host it on GitHub Pages, or attach it to an onboarding doc.
- 🔗 **Links to any scene.** `index.html#scene-4` opens straight to that step, which is handy in code reviews and Slack threads.
- 🎥 **A video export.** One command records a captioned MP4 (or GIF) you can post on X or LinkedIn.

## Install

Works with any agent that supports [Agent Skills](https://agentskills.io): Claude Code, Codex, Cursor, Gemini CLI, OpenCode and others.

```bash
npx skills add subash017/explain-repo
```

or manually (Claude Code):

```bash
git clone https://github.com/subash017/explain-repo ~/.claude/skills/explain-repo
```

Requires Node.js 18+. Nothing else.

## Use

Open any repo in your agent and say:

```
/explain-repo
```

or just ask: *"explain how this repo works"*, *"walk me through the request flow"*,
*"I want to contribute here, where do I start?"*

The agent writes `explain-repo/story.json`, validates it against your code, and renders
`explain-repo/index.html`. Open the file in your browser and press **Play**.

Keyboard: `←` `→` change scenes · `space` play or pause · `m` mute

### Post it

```bash
node ~/.claude/skills/explain-repo/scripts/export.mjs explain-repo/index.html --speed 1.6 --gif
```

This writes `explain-repo/tour.mp4` (and `tour.gif`): a silent video with the narration
shown as highlighted captions, sized to fit X's 2:20 limit. It needs Playwright
(`npm i -D playwright-core` is enough if you have Chrome) and ffmpeg. The script tells you
if either is missing.

## How it works

```
 scripts/scan.mjs             ← languages, tree, manifests, entry points,
          │                       symbol index with line numbers
          ▼
 your agent reads the repo
          │
          ▼
  explain-repo/story.json      ← components, edges, scenes, code refs + anchors
          │
          ▼
  scripts/validate.mjs         ← every file exists, every line range is real,
          │                       every anchor is found where it's claimed
          ▼
  scripts/render.mjs           ← embeds the real source lines, lays out the map
          │
          ▼
  explain-repo/index.html      ← one offline file, ~40 KB
```

The agent writes the explanation, and the scripts check it against your code. The skill is
[`SKILL.md`](SKILL.md) plus a few small Node scripts with no dependencies (the optional
video export uses Playwright). Read them in ten minutes.

You can also run the scripts yourself on a hand-written story:

```bash
node scripts/validate.mjs path/to/story.json --repo path/to/repo
node scripts/render.mjs   path/to/story.json --repo path/to/repo --out tour.html
```

The format is documented in [`references/story-schema.md`](references/story-schema.md).

## Examples

| Repo | Tour |
|---|---|
| [karpathy/nanoGPT](https://github.com/karpathy/nanoGPT) | [▶ nanoGPT](https://subash017.github.io/explain-repo/examples/nanoGPT/), training a GPT end to end |
| [karpathy/micrograd](https://github.com/karpathy/micrograd) | [▶ micrograd](https://subash017.github.io/explain-repo/examples/micrograd/), backprop in 150 lines |
| [comet-ml/opik](https://github.com/comet-ml/opik) (Python SDK) | [▶ Opik](https://subash017.github.io/explain-repo/examples/opik-python-sdk/), how `@opik.track` becomes a trace |

**Made a tour of a well-known repo?** Open a PR adding it to `examples/`. Good tours get featured here.

## Roadmap

- [x] MP4/GIF export, to post a tour on X or LinkedIn
- [x] Deep links to scenes
- [ ] `/explain-repo pr 123`: tour a pull request instead of the whole repo
- [ ] Natural offline voices (Kokoro) as an option
- [ ] Explanations in languages other than English
- [ ] GitHub Action: refresh the tour on every release

Ideas and PRs welcome. See the issues.

## Contributing

```bash
node --test        # 11 tests, no install needed
```

The best contributions are new example tours and fixes to the layout of unusual graphs.

## License

MIT
