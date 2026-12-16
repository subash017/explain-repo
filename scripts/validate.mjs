#!/usr/bin/env node
// Usage: node validate.mjs explain-repo/story.json [--repo .]
import path from 'node:path';
import { parseArgs, loadStory, validateStory } from './story.mjs';

const args = parseArgs(process.argv.slice(2));
const storyPath = args._[0] || 'explain-repo/story.json';
const repoDir = path.resolve(args.repo || '.');

let story;
try { story = loadStory(storyPath); } catch (e) { console.error(`ERROR ${e.message}`); process.exit(1); }

const { errors, warnings, stats } = validateStory(story, repoDir);
warnings.forEach((w) => console.log(`warn  ${w}`));
errors.forEach((e) => console.log(`ERROR ${e}`));
if (errors.length) {
  console.log(`\n${errors.length} error(s). Fix them and re-run.`);
  process.exit(1);
}
const mmss = `${Math.floor(stats.seconds / 60)}:${String(stats.seconds % 60).padStart(2, '0')}`;
console.log(`OK — ${stats.components} parts, ${stats.scenes} scenes, ${stats.words} words, ~${mmss}`);
