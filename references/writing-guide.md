# Writing a good tour

The reader is a competent developer who has 5 minutes and has never opened this repo.
After the tour they should be able to answer: *what are the parts, what happens when I
run it, and where would I make my first change?*

## Shape

1. **Overview (1 scene).** What the project does in one sentence, then the map. Focus all
   components, no code. Name the golden path you are about to trace.
2. **Golden path (4–7 scenes).** Follow one real execution in order. Each scene = one hop:
   which component, which function, what goes in, what comes out. Animate the edge you
   just travelled (`flow`). Show the 5–25 lines that do the work.
3. **Where to start (1 scene).** Where the knobs are, how to run it, and 2–4 `start_here`
   entries for a first contribution.

## Narration

- Speak like a senior engineer pairing with a friend. Concrete nouns, active verbs.
- Lead with *why this exists*, then *what it does*. "Training needs batches fast, so…"
- Give shapes and sizes when they clarify ("a batch of 12 sequences, 1024 tokens each").
- Name the surprising thing. Every codebase has a trick, shortcut or "huh" — say it.
- No markdown, no backticks, no bullet lists — it is read aloud.
- 40–90 words. If you need more, split the scene.

## Picking components

- Group by responsibility, not by folder. A component can span several files.
- Labels a newcomer would understand: "Training loop", not "train.py".
- `kind` drives colour: `entry` (what you run), `core` (the heart), `data`, `io`,
  `config`, `external` (libraries/services outside the repo).

## Anchors

The anchor is your proof. Copy a distinctive line fragment from inside the range,
e.g. `def forward(self, idx, targets=None):` — not `return x`, which appears everywhere.
If the validator says an anchor is not in range, your line numbers are wrong: re-read
the file with line numbers and fix the range.
