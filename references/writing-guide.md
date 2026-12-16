# Writing a tour for people who don't code

The viewer is a product manager, director, founder, or a sales or ops lead. They are smart
and busy, and they have never written code. They watch once, for about two minutes, and
they might share it. They should never need to know a programming word.

After the tour they can answer three questions:

1. **What is this?** What it does, in one sentence, and who it is for.
2. **How does it work?** The 4–7 main parts in everyday words, and one real example
   followed from start to finish.
3. **What does it rely on?** Outside services, data, paid services, anything that has to be
   running or paid for. Only what the code shows.

This is not a code review and not onboarding for engineers. Explain it the way an engineer
would explain it to their director in a meeting.

## Scene plan

5–9 scenes, 7 is typical. Each scene has a `kind`:

| # | kind | What it does |
|---|---|---|
| 1 | `what` | One sentence on what it is and who it's for. The whole map appears. |
| 2 | `parts` | Each part lights up in turn, with its everyday sentence. |
| 3–5 | `example` | Follow one real example. One step per scene; list the arrow you travel in `flow`. |
| 6 | `relies_on` | Outside services and data appear as tiles around the map. |
| 7 | `recap` | One line the viewer could repeat to their boss. |

## Writing rules

- Write for a smart person who has never coded. Use everyday comparisons: a front desk,
  flashcards, a filing cabinet, a recipe.
- **No code anywhere.** No file names, folder names or names from the code (`train.py`,
  `get_batch`, `userId`). The validator rejects anything that looks like one.
- **Banned unless explained in the same sentence:** function, class, method, API,
  endpoint, server, database, query, token, tensor, deploy, repo, repository, commit,
  branch, library, framework, module, script, variable, parameter, JSON, SDK, CLI, runtime,
  compile, backend, frontend, async, decorator, gradient, embedding, regex. To explain
  one, put the explanation in the same sentence in parentheses or after "— that is". For
  example: "It saves orders in a database (a digital filing cabinet)." Better still, just
  say "a digital filing cabinet".
- The validator only knows that list. Also avoid, or explain, words like model (in the AI
  sense), cache, pipeline, container, cluster, webhook, schema, payload, dependency.
- Say the project's name the way a person would read it aloud: "nano GPT", not "nanoGPT".
  Names written in code style are flagged.
- **Names of parts say what they do for people:** "Takes the order", "Cleanup", "Writing".
  Never a file or folder name.
- **20–50 words per scene**, short sentences, one idea. **At most 280 words in total**,
  which is about two minutes of voice. Bigger repos get simplified, not longer.
- **The example is real for this repo**, taken from its README, tests or sample data. Not
  invented. "Shakespeare goes in, Shakespeare-style text comes out" is good because the
  project ships that example.
- **"What it relies on" lists only what the code or config shows:** imports of outside
  services, settings for keys and web addresses, docker services, download links, graphics
  card use. Start from the "Outside services" section of `scan.mjs`, then check each item in
  the code. If you're not sure, say "looks like". If it relies on nothing outside itself,
  say so; that is useful to know too.
- Narration is read aloud. No markdown, no symbols, no lists. Write numbers the way you'd
  say them ("about a million").
- Only claim what you read. Plain language must not turn into made-up language.

## Good and bad narration (nanoGPT)

Each good example passes the jargon check and is 20–50 words.

**what**

- Good: "nano GPT teaches a computer to write like the text you give it. Feed it
  Shakespeare's plays and, after some practice, it writes new lines that sound like
  Shakespeare. It is a small project for people learning how tools like ChatGPT are built."
- Bad: "nanoGPT is a minimal PyTorch repo for training GPT models. train.py runs the
  training loop and model.py defines the Transformer class." (File names, "repo",
  "class", and nothing about who it's for.)

**parts**

- In the parts scene, name each part in focus order, using a word from its label.
- Good: "Three parts do the work. The cleanup step turns the plays into numbers a computer
  can count. The practice step reads those numbers over and over, getting better at
  guessing what comes next. The writing step uses that practice to write new text."
- Bad: "The data module tokenizes input, the configurator overrides globals, the training
  script runs forward and backward passes, and the sampler decodes tokens." (Engineering
  words a viewer can't picture.)

**example** (one step of the trip)

- Good: "Let's follow the plays through. First, the project downloads a collection of
  Shakespeare, about a million letters and spaces. It swaps every letter for a number, like
  a secret code, and keeps one tenth aside to test itself later."
- Bad: "prepare.py downloads input.txt, builds the stoi and itos lookup tables, and writes
  train.bin and val.bin as uint16 arrays." (Names from the code instead of what happens.)

**relies_on**

- Good: "It works best with a graphics card, the kind built for video games. It downloads
  the Shakespeare text from the internet the first time it runs. It can also start from
  OpenAI's GPT-2, downloaded from Hugging Face, a public sharing site."
- Bad: "Dependencies are torch, numpy, transformers, datasets, tiktoken and wandb. It
  requires CUDA and pulls pretrained weights through the Hugging Face API." (A package
  list. The viewer wants to know what must be bought, running or online.)

**recap**

- Good: "In one sentence: nano GPT reads a pile of text, practices guessing the next letter
  over and over, and then writes new text in the same style. It is small enough for one
  person to read all of it in an afternoon."
- Bad: "To recap: tokenization, a Transformer forward pass, cross-entropy loss, AdamW, and
  autoregressive sampling." (Passes the validator, still useless to a director. The list is
  a floor, not the goal.)

## The map

- 4–7 parts. Fewer is better. Group files by what they do, not by folder.
- Every part has an `icon` (one emoji), a `label` of at most 16 characters, and a `plain`
  sentence of at most 80 characters.
- Use `kind: "external"` for people or outside things on the map (a visitor, a customer).
- Arrow labels are one or two everyday words ("asks", "sends text"). They are shown on the
  map but not checked by the validator, so check them yourself.

## Evidence (hidden, but checked)

Every part lists its real `files`. Every tile and scene carries `evidence`: a file, a line
range and an `anchor`, a short piece of text copied exactly from inside that range. The viewer never sees it. The
validator checks it so the tour can't claim what the code doesn't do. Pick a distinctive
anchor (`def get_batch(split):`, not `return x`). If the validator says an anchor is not in
range, your line numbers are wrong: re-read the file with line numbers and fix the range.
