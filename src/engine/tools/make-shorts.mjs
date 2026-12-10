#!/usr/bin/env node
/**
 * make-shorts.mjs - a trend-aware vertical short from one book idea.
 *
 *   node src/engine/tools/make-shorts.mjs books/life-is-not-fair
 *   node src/engine/tools/make-shorts.mjs books/life-is-not-fair --list
 *   node src/engine/tools/make-shorts.mjs books/life-is-not-fair --pick 2 --trend "https://www.youtube.com/shorts/J4bAg2cRwX4"
 *
 * The trend layer reads a catalog of public YouTube formats and can refresh
 * itself from public transcripts. Rendering is local: Playwright stills,
 * ffmpeg zoompan, Windows SAPI voice, procedural SFX. Nothing is uploaded.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SHORTS_ASPECTS, DEFAULT_SHORTS_ASPECT, DEFAULT_SHORTS_FPS,
  normalizeShortsPlan, validateShortsPlan,
} from '../../shared/shorts-schema.js';
import { ideateShorts } from './shorts/ideate.mjs';
import { renderShorts } from './shorts/compose.mjs';
import { generateClips, DEFAULT_GEN_MODEL, GEN_MODELS } from './shorts/skills.mjs';
import { renderWithRemotion, renderWithHyperframes } from './lib/external-renderers.mjs';
import { ensurePhotoFile } from './lib/free-images.mjs';
import { writeFileRetry } from './lib/write-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');

const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const value = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const slugArg = args.find((a) => {
  if (a.startsWith('-') || /^\d+$/.test(a)) return false;
  if (a.startsWith('books/') || a.startsWith('books\\')) return true;
  return fs.existsSync(path.join(ROOT, 'books', a));
});
const slug = slugArg ? path.basename(slugArg.replace(/[\\/]+$/, '')) : null;
const json = has('--json');
const log = json ? (...m) => console.error(...m) : (...m) => console.log(...m);

if (!slug || !fs.existsSync(path.join(ROOT, 'books', slug)) || has('--help') || has('-h')) {
  console.log(`make-shorts - trend-aware vertical clips from a book

  node src/engine/tools/make-shorts.mjs books/<slug> [options]

  --list              print the ideas and exit
  --pick <n>          render idea n (default 1)
  --trend <text|url>  use a named trend or a public YouTube reference
  --angle <text>      force the book idea/topic
  --plan <file>       render an existing shorts-plan.json
  --aspect <id>       ${Object.keys(SHORTS_ASPECTS).join(' | ')} (default ${DEFAULT_SHORTS_ASPECT})
  --width <px>        output width (default native, 1080 for 9:16)
  --fps <n>           frames per second (default ${DEFAULT_SHORTS_FPS})
  --voice <name>      Windows SAPI voice, or auto
  --silent            no narration
  --no-sfx            no sound effects
  --no-loop           no loop frame
  --offline           skip public transcript refresh
  --refresh-trends    force a fresh YouTube transcript read
  --out <file>        output mp4
  --json              machine-readable summary
  --gen-video         generate AI video clips per scene via belt (Seedance/Veo via inference.sh)
  --renderer <id>     ffmpeg | remotion | hyperframes (default ffmpeg)
  --max-gen-seconds <n>  cost guard: skip generation over n seconds total
  --gen-model <id>    generative model (default ${DEFAULT_GEN_MODEL})
`);
  process.exit(slug ? 0 : 2);
}

const aspect = value('--aspect', DEFAULT_SHORTS_ASPECT);
if (!SHORTS_ASPECTS[aspect]) {
  console.error(`unknown aspect "${aspect}"; use ${Object.keys(SHORTS_ASPECTS).join(', ')}`);
  process.exit(2);
}
const fps = Number(value('--fps', DEFAULT_SHORTS_FPS));
if (!Number.isFinite(fps) || fps < 12 || fps > 60) {
  console.error('--fps must be 12..60');
  process.exit(2);
}
const requestedWidth = Number(value('--width', 0)) || 0;
const genVideo = has('--gen-video');
const renderer = value('--renderer', 'ffmpeg');
if (!['ffmpeg', 'remotion', 'hyperframes'].includes(renderer)) {
  console.error(`--renderer must be ffmpeg | remotion | hyperframes (got "${renderer}")`);
  process.exit(2);
}
const maxGenRaw = value('--max-gen-seconds', null);
const maxGenSeconds = maxGenRaw == null ? null : Number(maxGenRaw);
if (maxGenRaw != null && (!Number.isFinite(maxGenSeconds) || maxGenSeconds <= 0)) {
  console.error('--max-gen-seconds must be a positive number of seconds');
  process.exit(2);
}
const genModel = value('--gen-model', DEFAULT_GEN_MODEL);
if (genVideo && !GEN_MODELS.has(genModel)) {
  console.error(`--gen-model must be one of ${[...GEN_MODELS].join(', ')}`);
  process.exit(2);
}
if (genVideo && renderer !== 'ffmpeg') {
  console.error('--gen-video requires --renderer ffmpeg (generative clips compose into the FFmpeg timeline)');
  process.exit(2);
}
const base = SHORTS_ASPECTS[aspect];
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const width = requestedWidth > 0 ? even(requestedWidth) : base.width;
const size = { width, height: even(base.height * (width / base.width)) };

function publicIdea(idea, i) {
  return {
    n: i + 1,
    title: idea.title,
    hook: idea.hook,
    angle: idea.angle,
    format: idea.format || idea.trend?.format || null,
    trend: idea.trend?.title || null,
    source: idea.trend?.source || null,
    reference: idea.trend?.reference?.url || null,
    seconds: idea.targetSec,
  };
}

let plan;
if (value('--plan')) {
  const file = path.resolve(value('--plan'));
  plan = normalizeShortsPlan(JSON.parse(fs.readFileSync(file, 'utf8')), { aspect });
} else {
  const result = await ideateShorts({
    slug,
    trend: value('--trend'),
    angle: value('--angle'),
    maxIdeas: Number(value('--max-ideas', 4)) || 4,
    offline: has('--offline'),
    refresh: has('--refresh-trends'),
  });
  if (has('--list')) {
    if (json) {
      process.stdout.write(`${JSON.stringify({
        slug: result.slug,
        book: result.bookContext.title,
        trend: result.trend,
        ideas: result.ideas.map(publicIdea),
      }, null, 2)}\n`);
    } else {
      log(`book: ${result.bookContext.title}`);
      log(`format: ${result.trend?.formatLabel || result.trend?.title || 'none'} (${result.trend?.source || 'none'})`);
      for (const [i, idea] of result.ideas.entries()) {
        const p = publicIdea(idea, i);
        log(`${p.n}. ${p.hook}`);
        log(`   angle: ${p.angle} | ${p.format || 'none'} | ${p.seconds}s | ref: ${p.reference || p.trend || 'none'}`);
      }
    }
    process.exit(0);
  }
  const pick = Math.max(1, Number(value('--pick', 1)) || 1);
  const idea = result.ideas[pick - 1] || result.ideas[0];
  if (!idea) {
    console.error('no ideas came back from the book');
    process.exit(1);
  }
  plan = normalizeShortsPlan({
    ...idea,
    aspect,
    fps,
    loopable: !has('--no-loop'),
  }, { fallbackTitle: result.bookContext.title, aspect });
}

plan.fps = fps;
plan.aspect = aspect;
plan.loopable = !has('--no-loop');

const check = validateShortsPlan(plan);
for (const w of check.warnings) log(`warning: ${w}`);
if (!check.ok) {
  for (const e of check.errors) console.error(`error: ${e}`);
  process.exit(1);
}

const bookDir = path.join(ROOT, 'books', slug);
if (!fs.existsSync(bookDir)) {
  console.error(`no book at books/${slug}`);
  process.exit(2);
}
const outDir = path.join(bookDir, 'shorts');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.resolve(value('--out', path.join(outDir, `${slug}-short.mp4`)));
writeFileRetry(path.join(outDir, 'shorts-plan.json'), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');

const workDir = path.join(outDir, 'work');

/* A photo scene shows a real photograph. Missing photos are fetched free or
   generated inside this render click; the sidecar travels with the file and
   the credits ride the short's final frame. */
const photoCredits = [];
for (const s of plan.scenes || []) {
  if (s.visual?.kind !== 'photo') continue;
  const { credit } = await ensurePhotoFile({
    src: s.visual.src, prompt: s.visual.prompt,
    photosDir: path.join(outDir, 'photos'),
    log: (m) => log(`[shorts] ${m}`),
  });
  photoCredits.push(credit);
}
if (photoCredits.length) log(`[shorts] ${photoCredits.length} photo scene${photoCredits.length === 1 ? '' : 's'}, credited on the last frame`);

const sceneText = (scene) => scene.text || scene.visual?.text || scene.caption || '';
const renderScenes = (plan.scenes || []).map((scene) => ({
  text: sceneText(scene),
  caption: scene.caption,
  dur: Number(scene.dur) || 2000,
}));
const started = Date.now();
let result;

if (renderer === 'remotion') {
  result = await renderWithRemotion({
    scenes: renderScenes, size, fps: plan.fps, title: plan.title, workDir, outFile,
    log: (m) => log(`[shorts] ${m}`),
  });
} else if (renderer === 'hyperframes') {
  result = await renderWithHyperframes({
    scenes: renderScenes, size, fps: plan.fps, title: plan.title, workDir, outFile,
    log: (m) => log(`[shorts] ${m}`),
  });
} else {
  let genClips = null;
  if (genVideo) {
    log('[shorts] generating AI video clips via belt...');
    /* Generate beside the render work dir, not inside it: renderShorts clears
       workDir on every run and would delete the clips before compositing. */
    genClips = await generateClips(plan, {
      model: genModel,
      maxGenSeconds,
      workDir: outDir,
      log: (m) => log(`[shorts] ${m}`),
    });
  }
  result = await renderShorts({
    plan, size, workDir, outFile,
    silent: has('--silent'),
    sfx: !has('--no-sfx'),
    voice: value('--voice', 'auto'),
    genClips,
    credits: photoCredits,
    log: (m) => log(`[shorts] ${m}`),
  });
}
result.elapsedSec = Math.round((Date.now() - started) / 100) / 10;

const summary = {
  ok: true,
  book: slug,
  name: path.basename(outFile),
  file: result.outFile,
  aspect: plan.aspect,
  size: result.size,
  fps: plan.fps,
  scenes: result.scenes,
  seconds: Math.round(result.durationMs / 100) / 10,
  voice: result.voice,
  sfx: result.sfx,
  loopable: result.loopable,
  format: plan.format || plan.trend?.format || null,
  trend: plan.trend?.title || null,
  reference: plan.reference?.url || null,
  elapsedSec: Math.round((Date.now() - started) / 100) / 10,
};
if (json) process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
else {
  log(`[shorts] wrote ${summary.file}`);
  log(`[shorts] ${summary.seconds}s, ${summary.scenes} scenes, ${summary.size.width}x${summary.size.height}`);
}
