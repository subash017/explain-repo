<div align="center">

# explain-repo

**Your coding agent gives you a narrated, animated tour of any codebase.**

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

## How it works

```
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
[`SKILL.md`](SKILL.md) plus two zero-dependency Node scripts. Read them in five minutes.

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

- [ ] MP4 export, to post a tour on X or LinkedIn
- [ ] `/explain-repo pr 123`: tour a pull request instead of the whole repo
- [ ] Natural offline voices (Kokoro) as an option
- [ ] Explanations in languages other than English
- [ ] GitHub Action: refresh the tour on every release

Ideas and PRs welcome. See the issues.

## License

MIT
