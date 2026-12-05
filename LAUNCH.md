# Launch kit (delete this file before you publish, or keep it private)

Stars come from distribution, not code. Plan: ship 3 to 5 example tours of famous repos,
then post the GIF everywhere on the same day.

## Before launch

1. Publish the repo as `subashjayakumar/explain-repo`. If your GitHub handle is different,
   update `CREDIT_URL` in `scripts/render.mjs` and the install lines in the README.
2. Enable GitHub Pages (Settings → Pages → main branch, root) so
   `https://<you>.github.io/explain-repo/examples/nanoGPT/` plays in the browser.
   Then point the README's "Watch the tour" link to that URL.
3. Add topics: `agent-skills`, `claude-code`, `claude-skills`, `codex`, `onboarding`,
   `developer-tools`, `code-visualization`.
4. Make 3 to 4 more example tours of repos people love, such as micrograd, FastAPI, Opik,
   express and llama.cpp. Each one is a reason to tag that project's community.
5. Submit PRs to skill directories: awesome-claude-skills lists, skills.sh, and the
   awesome-claude-code lists.

## Posts

**X / Threads**
> I made my coding agent explain codebases like a senior engineer on your first day.
>
> /explain-repo → architecture map, one real flow traced end to end, narrated, with the
> exact source lines. One offline HTML file. No API keys.
>
> Here's nanoGPT explained in 4 minutes 👇
> [GIF] github.com/subashjayakumar/explain-repo

**LinkedIn**
> Contributing to open source, the hardest part is the first hour: figuring out how
> the repo actually works.
>
> So I built explain-repo, an Agent Skill for Claude Code / Codex / Cursor. You type
> /explain-repo and get a narrated, animated tour: the components, one request traced
> through them, and the real code behind every sentence.
>
> One twist: the agent has to prove every claim. Each code reference carries an anchor
> that must exist at those exact lines, or the build fails. No made-up explanations.
>
> Free and open source. Link in the first comment.

**Reddit** (r/ClaudeAI, r/ChatGPTCoding, r/programming on a weekend, r/SideProject, r/buildinpublic)
> Title: I made an agent skill that turns any repo into a narrated, step-through tour (nanoGPT demo)
> Body: the GIF, 3 lines on what it does, the anchor-validation idea, and a question asking
> which repo people want explained next. Then reply with tours of those repos.

**Show HN**
> Show HN: explain-repo – your coding agent narrates a tour of any codebase

## The growth loop

Every generated tour has a "made with explain-repo" link in its footer. Each tour someone
commits or shares is a small ad. Ask people to post their tours, and repost the best ones.
