# story.json schema

```jsonc
{
  "repo": {
    "name": "nanoGPT",                       // required
    "url": "https://github.com/karpathy/nanoGPT", // optional: enables "open on GitHub" links
    "ref": "master",                          // optional: branch or commit for links
    "tagline": "The simplest, fastest repo for training medium-sized GPTs.", // required, one line
    "language": "Python"                      // optional
  },

  // The architecture map. 4–8 nodes is the sweet spot.
  "components": [
    {
      "id": "data",                           // required, unique, [a-z0-9_-]
      "label": "Data prep",                   // required, ≤ 18 chars (fits the box)
      "kind": "data",                         // optional: entry | core | data | io | config | external
      "files": ["data/shakespeare_char/prepare.py"], // required: real paths (files or dirs)
      "blurb": "Tokenizes text into train.bin / val.bin" // optional, ≤ 60 chars
    }
  ],

  // Arrows between components. Drawn on the map; animated when a scene lists them.
  "edges": [
    { "id": "e1", "from": "data", "to": "train", "label": "train.bin" }
  ],

  // The tour. Shown in order.
  "scenes": [
    {
      "id": "overview",                       // required, unique
      "title": "The whole repo in 4 boxes",   // required, ≤ 50 chars
      "narration": "Spoken text, 40–90 words, plain sentences.", // required
      "focus": ["data", "train"],             // component ids to highlight (others dim)
      "flow": ["e1"],                         // edge ids to animate, in order
      "code": [                               // 0–2 code refs; renderer embeds real lines
        {
          "file": "train.py",
          "lines": [116, 131],                // inclusive, ≤ 30 lines
          "anchor": "def get_batch(split):",  // required: verbatim text inside the range
          "note": "Random windows of block_size tokens; y is x shifted by one." // optional caption
        }
      ]
    }
  ],

  // Optional: shown on the final screen as contributor entry points.
  "start_here": [
    { "title": "Change the model size", "file": "config/train_shakespeare_char.py", "why": "Every hyperparameter is a plain global." }
  ]
}
```

Validation rules (enforced by `scripts/validate.mjs`):

- every `components[].files` path exists in the repo
- every edge `from`/`to`, scene `focus`, scene `flow` id exists
- every code ref file exists, `lines` within the file, range ≤ 30 lines,
  and `anchor` appears verbatim inside the range
- narration 15–140 words; titles ≤ 50 chars; labels ≤ 18 chars
- at least 3 scenes; ids unique
