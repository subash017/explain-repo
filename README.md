<div align="center">

# explain-repo

**Hand your PM a 2-minute tour of any repo.**

[![ci](https://github.com/subash017/explain-repo/actions/workflows/ci.yml/badge.svg)](https://github.com/subash017/explain-repo/actions/workflows/ci.yml) ![license MIT](https://img.shields.io/badge/license-MIT-blue)

Your coding agent reads the code and makes a short, narrated tour in plain English:
what the project is, its main parts, one real example followed start to finish, and what
it relies on. No code on screen. Made for people who don't write code.

No API keys. No account. The voice runs on your own computer.

![explain-repo explaining nanoGPT](docs/demo.gif)

[**Watch the full video with sound**](docs/demo.mp4)

[Install](#install) · [Examples](#examples)

</div>

---

## Why

Engineers know what their repo does. Their product manager, director or customer often
doesn't, and a README written for developers doesn't help them. The usual fix is a meeting
where an engineer draws boxes on a whiteboard.

`explain-repo` makes that explanation once, as something you can send: a page or a video
that answers three questions in about two minutes.

1. **What is this?** What it does, in one sentence, and who it is for.
2. **How does it work?** The 4–7 main parts in everyday words, and one real example
   followed through them.
3. **What does it rely on?** Outside services, data, graphics cards, settings for keys.
   Only what the code shows.

## What you get

- **A tour page.** One HTML file that works offline. A map of the parts with an icon and an
  everyday sentence for each, and an animated dot that follows the example from part to
  part. It works on a phone.
- **A narrator voice.** Generated on your computer with [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)
  and embedded in the page.
- **Big captions** that highlight word by word as the voice speaks.
- **Controls:** play/pause, back/next, mute, progress. Keys: `←` `→` `space` `m`.
  Links to any scene with `index.html#scene-3`.
- **Videos to share (optional).** A 16:9 MP4 and a 9:16 MP4, 1080p, with the voice and the
  captions. A short GIF if you want one.
- **Plain words, checked.** The validator rejects code-style names (like file names and names_with_underscores) and a
  list of common engineering words unless they're explained in the same sentence.

## How it stays accurate

Plain language is easy to get wrong, so every scene and every "relies on" tile carries
hidden evidence: a file, a line range, and a short piece of text copied exactly from that
range. Every part on the map lists the real files behind it. Before
anything is rendered, `validate.mjs` checks that each file exists, each range is real and
each piece of text is where the agent says it is. If the agent gets it wrong, the build
fails instead of shipping a wrong explanation.

The evidence never appears in the tour. It stays in `explain-repo/story.json`, so anyone
can audit the claims later.

## Install

Works with any agent that supports [Agent Skills](https://agentskills.io): Claude Code, Codex, Cursor, Gemini CLI, OpenCode and others.

```bash
npx skills add subash017/explain-repo
```

or manually (Claude Code):

```bash
git clone https://github.com/subash017/explain-repo ~/.claude/skills/explain-repo
```

## Use

Open any repo in your agent and say:

```
/explain-repo
```

or just ask: *"explain this repo to my PM"*, *"explain this project in plain English"*,
*"what does this project do?"*

The agent scans the repo, writes `explain-repo/story.json`, checks it against the code,
records the voice and writes `explain-repo/index.html`. Open it in a browser and press
**Play**.

The first time, the voice is installed and its model downloaded (a few hundred MB, one time;
it can take several minutes). If that is cut off, run it again: finished scenes are kept.
After that it works offline. If the download fails, you still get the page, with captions
and your browser's built-in voice.

### Make a video

```bash
node ~/.claude/skills/explain-repo/scripts/export.mjs explain-repo/index.html
```

This writes `explain-repo/tour.mp4` (16:9) and `explain-repo/tour-vertical.mp4` (9:16),
both with sound. Use `--format landscape` or `--format vertical` for one, and `--gif` for a
12-second GIF. It takes a few minutes per format.

It needs ffmpeg and Playwright. Playwright is found next to the skill, in the folder you run
it from, or in the skill's own tools folder. If it's missing, the command prints the exact
line to run once:

```bash
npm install --prefix <tools folder it names> playwright-core
```

That uses your installed Google Chrome. No Chrome? Also run `npx playwright install chromium`.
It won't make a silent video: if the voice wasn't recorded, it stops and says so.

## Requirements

- **Node.js 18+** for the page. Nothing else to install by hand.
- **First voice run:** downloads a few hundred MB, one time.
- **Video:** ffmpeg and Chrome as well.

## How it works

```
 scripts/scan.mjs          ← folder tree, entry points, line numbers,
          │                    outside services the code uses
          ▼
 your agent reads the repo
          │
          ▼
 explain-repo/story.json   ← parts, scenes, narration + hidden evidence
          │
          ▼
 scripts/validate.mjs      ← evidence is real, words are plain, length fits 2 minutes
          │
          ▼
 scripts/voice.mjs         ← narrator voice per scene (Kokoro, local)
          │
          ▼
 scripts/render.mjs        ← one offline HTML page
          │
          ▼
 scripts/export.mjs        ← optional MP4s with sound
```

The agent writes the explanation, and the scripts check it. The skill is
[`SKILL.md`](SKILL.md) plus a few small Node scripts. The format is documented in
[`references/story-schema.md`](references/story-schema.md) and the writing rules in
[`references/writing-guide.md`](references/writing-guide.md).

You can run the scripts yourself on a hand-written story:

```bash
node scripts/validate.mjs path/to/story.json --repo path/to/repo
node scripts/voice.mjs    path/to/story.json
node scripts/render.mjs   path/to/story.json --repo path/to/repo --out tour.html
```

## Examples

| Repo | Tour |
|---|---|
| [karpathy/nanoGPT](https://github.com/karpathy/nanoGPT) | [▶ nanoGPT](https://subash017.github.io/explain-repo/examples/nanoGPT/): a computer learns to write like Shakespeare |
| [karpathy/micrograd](https://github.com/karpathy/micrograd) | [▶ micrograd](https://subash017.github.io/explain-repo/examples/micrograd/): how a computer learns from its mistakes, in a tiny project |
| [comet-ml/opik](https://github.com/comet-ml/opik) (Python SDK) | [▶ Opik](https://subash017.github.io/explain-repo/examples/opik-python-sdk/): keeping a record of what an AI app did |
| [ollama/ollama](https://github.com/ollama/ollama) | [▶ Ollama](https://subash017.github.io/explain-repo/examples/ollama/): run ChatGPT-style AI on your own computer |
| [openai/whisper](https://github.com/openai/whisper) | [▶ Whisper](https://subash017.github.io/explain-repo/examples/whisper/): turning recorded speech into text |
| [microsoft/markitdown](https://github.com/microsoft/markitdown) | [▶ MarkItDown](https://subash017.github.io/explain-repo/examples/markitdown/): turning office files into text that AI can read |
| [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) | [▶ Uptime Kuma](https://subash017.github.io/explain-repo/examples/uptime-kuma/): knowing when your website goes down |
| [danielgatis/rembg](https://github.com/danielgatis/rembg) | [▶ rembg](https://subash017.github.io/explain-repo/examples/rembg/): removing the background from a photo |

Each one plays with the recorded narrator. Press Play and turn your sound on.

**Made a tour of a well-known repo?** Open a PR adding it to `examples/`.

## Roadmap

- [ ] Optional background music
- [ ] Tours in languages other than English
- [ ] `/explain-repo pr 123`: a tour of a pull request instead of the whole repo

Ideas and PRs welcome. See the issues.

## Contributing

```bash
node --test        # no install needed
```

Voice and video tests need Kokoro, Chrome and ffmpeg; they run with `EXPLAIN_REPO_E2E=1`.

## License

MIT. The Kokoro voice model is Apache-2.0.
