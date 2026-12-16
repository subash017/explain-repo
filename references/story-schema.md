# story.json schema (v2)

The agent writes `explain-repo/story.json`. Everything a viewer sees comes from the plain
fields (`label`, `plain`, `title`, `narration`). `files` and `evidence` are never shown;
they are the proof the validator checks against the code.

```jsonc
{
  "repo": {
    "name": "fixture",                               // required, shown on the title card
    "tagline": "A tiny lookup service used by the tests." // required: plain answer to "what is this?"
  },

  // The parts on the map. 4–7 is the sweet spot (warning above 8).
  "components": [
    {
      "id": "store",                                 // required, unique, letters/digits/_/-
      "label": "Memory",                             // required, ≤ 16 chars, what it does for people
      "icon": "🗄️",                                  // required, one emoji
      "plain": "Remembers facts and looks them up by name.", // required, ≤ 80 chars, one sentence
      "files": ["src/store.py"],                     // real paths (files or folders); hidden
      "kind": "core"                                 // optional: "core" (default) or "external"
    },
    { "id": "user", "label": "Visitor", "icon": "🙂", "plain": "The person or system asking a question.", "files": [], "kind": "external" }
  ],

  // Arrows between parts. Animated when a scene lists them in "flow".
  "edges": [
    { "id": "e2", "from": "app", "to": "store", "label": "looks up" } // label: one or two everyday words
  ],

  // What the product depends on. Shown as tiles in the relies_on scene.
  "relies_on": [
    {
      "icon": "🔗",
      "label": "Shared address",                      // ≤ 16 chars
      "plain": "An optional web address setting for a shared copy of the facts.", // ≤ 80 chars
      "evidence": [{ "file": "src/store.py", "lines": [7, 7], "anchor": "STORE_URL" }]
    }
  ],

  // The tour, in order. 5–9 scenes.
  "scenes": [
    {
      "id": "s3",                                    // required, unique
      "kind": "example",                             // what | parts | example | relies_on | recap
      "title": "One question, start to finish",      // required, ≤ 40 chars
      "narration": "Say a visitor asks about the name hello. ...", // 20–50 words, read aloud
      "focus": ["user", "app", "store"],             // part ids to light up (others dim)
      "flow": ["e1", "e2"],                          // edge ids to animate, in order
      "evidence": [                                  // 1–2 refs; hidden, checked
        { "file": "src/app.py", "lines": [4, 8], "anchor": "def handle(request):" }
      ]
    }
  ]
}
```

A complete, valid example is `test/fixture/story.json`.

## Validation rules

`scripts/validate.mjs` enforces these. Errors stop the render; warnings don't.

**Repo**
- `repo.name` and `repo.tagline` required. The tagline is checked for jargon.
- `start_here` is an error (removed in v2).

**Components**
- At least one. More than 8 is a warning.
- `id` unique, letters, digits, `_` or `-`.
- `label` required, at most 16 characters. `icon` required. `plain` required, at most 80
  characters. Label and plain are checked for jargon.
- `files`: at least one existing path, unless `kind` is `"external"`. Every path must exist.
- `kind` other than `core`/`external` is a warning. `blurb` is a warning (use `plain`).

**Edges**
- `id` unique. `from` and `to` must be component ids.
- `label` optional, at most 16 characters, checked for jargon.

**relies_on**
- At least one tile. Each needs `icon`, `label` (≤ 16), `plain` (≤ 80), both jargon-checked,
  and at least one `evidence` ref.

**Scenes**
- 5 to 9 scenes. `id` unique. `kind` is one of `what`, `parts`, `example`, `relies_on`,
  `recap`. At least one `example` scene and one `relies_on` scene.
- `title` required, at most 40 characters. Title and narration are checked for jargon.
- `narration` 20–50 words. Markdown or code symbols (`` ` * # ``) are a warning.
- `focus` ids must be components; `flow` ids must be edges.
- In a `parts` scene, a focused part whose label word isn't in the narration, or is named
  out of `focus` order, is a warning (the page then can't light it at the right moment).
- At least one `evidence` ref. More than 2 is a warning. `code` is an error (renamed to
  `evidence`).

**Length**
- At most 280 words of narration in total.
- Estimated length = words ÷ 2.3 + 0.8 s per scene. Over 135 s (2:15) is a warning naming
  the longest scene.

**Evidence refs** (`{ file, lines: [start, end], anchor }`)
- `file` exists inside the repo.
- `lines` are 1-based, start ≤ end, within the file, at most 30 lines.
- `anchor` appears exactly as written inside that range. If it is elsewhere in the file,
  the error says which line it was found at.

**Jargon** (`scripts/jargon.mjs`)
- Always flagged: anything that looks like code — `snake_case`, `camelCase` (a lowercase
  start with a capital inside, so "nanoGPT" too) and `name.ext` file names.
- Flagged unless the same sentence explains it: function, class, method, API, endpoint,
  server, database, query, token, tensor, deploy, deployment, repo, repository, commit,
  branch, library, framework, module, script, variable, parameter, JSON, SDK, CLI, runtime,
  compile, backend, frontend, async, decorator, gradient, embedding, regex, and their
  plural and -ed/-ing forms. A sentence counts as explaining when it contains a
  parenthesis or "— that is" / "— which".
