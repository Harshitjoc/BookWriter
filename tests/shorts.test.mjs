import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { group, ok, report, withScratch, ROOT, SCRATCH } from './harness.mjs';
import { discoverYoutubeFormats, pickYoutubeFormatForBook } from '../src/engine/tools/shorts/youtube-trends.mjs';
import { ideateShorts, pickDiagramShape } from '../src/engine/tools/shorts/ideate.mjs';
import { normalizeShortsPlan, validateShortsPlan, estimateShortsDuration } from '../src/shared/shorts-schema.js';
import { buildShortsHtml } from '../src/engine/tools/shorts/renderer.mjs';
import { renderShorts, ANIM_SAMPLE_HZ } from '../src/engine/tools/shorts/compose.mjs';

group('the trend layer researches video formats, not headlines');
const found = await discoverYoutubeFormats({ niche: 'life-is-not-fair', offline: true, limit: 6 });
ok('catalog returns formats', found.trends.length >= 5);
ok('no news source', !found.trends.some((t) => /news|rss|google-trends/i.test(t.source || '')));
ok('every trend has a public reference or evidence', found.trends.every((t) => t.reference?.url || t.evidence));
ok('the catalog includes real view counts', found.trends.some((t) => (t.reference?.views || 0) > 1000000));
ok('formats carry timing DNA', found.trends.every((t) => t.timing?.hookMs > 0));
ok('formats carry scene structure', found.trends.every((t) => Array.isArray(t.structure) && t.structure.length >= 3));
ok('the source is public catalog', found.source === 'youtube-format-catalog');
const picked = await pickYoutubeFormatForBook('life-is-not-fair', { title: 'Life Is Not Fair', pages: ['The Myth of Fairness', 'Unfair Events in Life', 'The Role of Luck and Circumstances'] }, { offline: true });
ok('a life and fair book picks a reframe format', ['direct-reframe', 'cinematic-lesson'].includes(picked.format), picked.format);
ok('the picked format keeps its reference', /youtube\.com\/shorts\//.test(picked.reference?.url || ''), picked.reference?.url);
ok('the picked format has timing', picked.timing?.hookMs > 0);

group('ideation builds viral structure from the book');
const result = await ideateShorts({ slug: 'life-is-not-fair', offline: true, maxIdeas: 2 });
ok('ideation returns ideas', result.ideas.length === 2);
const idea = result.ideas[0];
ok('the hook is 3 seconds or less', idea.scenes[0].dur <= 3000);
ok('the short is 15 to 25 seconds', idea.targetSec >= 15 && idea.targetSec <= 25);
ok('the short has six beats', idea.scenes.length === 6);
ok('the loop returns to the hook', idea.scenes.at(-1).visual.kind === 'loop-frame');
ok('ideas use page content', /myth|fair/i.test(idea.hook) || /myth|fair/i.test(idea.scenes[0].narration));
ok('each scene has narration', idea.scenes.every((s) => s.narration));

const plan = normalizeShortsPlan(idea, { fallbackTitle: result.bookContext.title });
const check = validateShortsPlan(plan);
ok('the plan validates', check.ok, check.errors.join(', '));
ok('the plan keeps the format DNA', (plan.format || plan.trend?.format) === picked.format);
ok('the plan keeps the reference', /youtube\.com/.test(plan.reference?.url || ''));
ok('duration estimate matches', estimateShortsDuration(plan) > 14000);
ok("the turn carries the page's own drawing or nothing",
  idea.scenes[2].visual.art == null || idea.scenes[2].visual.art.kind === 'diagram');

group('a scene may carry an engine drawing beside its words');
const artPlan = normalizeShortsPlan({
  title: 'One shape',
  aspect: '9:16',
  scenes: [
    {
      id: 'turn', dur: 2800, text: 'the turn', caption: 'the turn',
      visual: { kind: 'reveal', text: 'the turn', art: { kind: 'diagram', shape: 'pipeline', animate: 'build' } },
    },
    {
      id: 'walk', dur: 2000, text: 'a figure crosses', caption: 'the walk',
      visual: { kind: 'callout', text: 'a figure crosses', art: { kind: 'figure', figure: 'stickPose', animate: 'walk' } },
    },
  ],
});
ok('normalize keeps the drawing', artPlan.scenes[0].visual.art?.shape === 'pipeline');
const artCheck = validateShortsPlan(artPlan);
ok('legal drawings validate', artCheck.ok, artCheck.errors.join(', '));

const badShape = normalizeShortsPlan({
  title: 'x',
  scenes: [{ id: 's', visual: { kind: 'reveal', text: 'x', art: { kind: 'diagram', shape: 'nonsense' } } }],
});
ok('an unknown diagram shape is refused', !validateShortsPlan(badShape).ok);

const badWave = normalizeShortsPlan({
  title: 'x',
  scenes: [{ id: 'w', visual: { kind: 'reveal', text: 'x', art: { kind: 'diagram', shape: 'row', animate: 'wave' } } }],
});
ok('a wave needs a figure with limbs', !validateShortsPlan(badWave).ok);

const badTilt = normalizeShortsPlan({
  title: 'x',
  scenes: [{ id: 't', visual: { kind: 'callout', text: 'x', art: { kind: 'figure', figure: 'stickPose', animate: 'tilt' } } }],
});
ok('a tilt needs an isometric figure', !validateShortsPlan(badTilt).ok);

const badFrame = normalizeShortsPlan({
  title: 'x',
  scenes: [{ id: 'k', visual: { kind: 'kinetic-text', text: 'x', art: { kind: 'diagram', shape: 'row' } } }],
});
ok('a kinetic-text frame cannot carry art', !validateShortsPlan(badFrame).ok);

group("ideation picks a shape from the page's own words");
ok('shrinking words pick a funnel', pickDiagramShape('the pool of hours keeps shrinking') === 'funnel');
ok('steps in time pick a timeline', pickDiagramShape('it happens in three stages') === 'timeline');
ok('before and after pick the pair', pickDiagramShape('life before, and after') === 'beforeAfter');
ok('confrontation picks the attack', pickDiagramShape('the attack on your attention') === 'attack');
ok('a process picks the pipeline', pickDiagramShape('an assembly line of choices') === 'pipeline');
ok('quiet words pick nothing', pickDiagramShape('a calm page about fairness') === null);

group('the renderer embeds the drawing');
const artHtml = buildShortsHtml({
  plan: artPlan, size: { width: 1080, height: 1920 }, motionHref: 'film-motion.js', timings: [2800, 2000],
});
ok('the drawing is embedded', /<svg/.test(artHtml));
ok('the frame declares its animation', /data-anim="build"/.test(artHtml));
ok('the frame carries its measured length', /--scene-ms:2800ms/.test(artHtml));
ok('the motion runtime is loaded', /film-motion\.js/.test(artHtml));
ok('an art frame gets the art layout', /class="scene reveal has-art/.test(artHtml));
ok('a text-only frame stays plain', !/class="scene kinetic has-art/.test(artHtml));

let refusedArt = '';
try {
  buildShortsHtml({
    plan: { title: 'x', scenes: [{ id: 'a', dur: 2000, visual: { kind: 'reveal', text: 'x', art: { kind: 'figure', figure: 'nopeFigure' } } }] },
    size: { width: 1080, height: 1920 },
  });
} catch (e) { refusedArt = e.message; }
ok('an unknown figure is refused at render time', /could not be drawn/.test(refusedArt), refusedArt);

group('an animated short renders end to end');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
const hasFfprobe = spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0;
ok('ffmpeg is installed', hasFfmpeg);
ok('ffprobe is installed', hasFfprobe);

if (hasFfmpeg && hasFfprobe) {
  await withScratch(async () => {
    const shortPlan = normalizeShortsPlan({
      title: 'A moving short',
      aspect: '9:16',
      loopable: false,
      scenes: [
        {
          id: 'build', dur: 2400, text: 'the idea takes shape', caption: 'it builds',
          visual: { kind: 'reveal', text: 'the idea takes shape', art: { kind: 'diagram', shape: 'pipeline', animate: 'build' } },
          motion: { type: 'none' },
        },
        {
          id: 'card', dur: 1800, text: 'one idea, one page', caption: '',
          visual: { kind: 'kinetic-text', text: 'one idea, one page' },
          motion: { type: 'none' },
        },
      ],
    }, { fallbackTitle: 'A moving short' });
    const runDir = path.join(ROOT, 'books', SCRATCH, 'shorts-run');
    let out;
    try {
      out = await renderShorts({
        plan: shortPlan, size: { width: 540, height: 960 }, workDir: runDir,
        outFile: path.join(runDir, 'short.mp4'), silent: true, sfx: false,
      });
    } catch (e) {
      ok('the animated short was made', false, e.message);
      return;
    }
    ok('the animated short was made', fs.existsSync(out.outFile), path.basename(out.outFile));
    ok('it is an mp4', fs.readFileSync(out.outFile).subarray(4, 8).toString('ascii') === 'ftyp');
    ok('it has weight', fs.statSync(out.outFile).size > 20_000, `${fs.statSync(out.outFile).size} bytes`);

    const framesDir = path.join(out.workDir, 'frames');
    const steps = Math.max(8, Math.ceil((2400 * ANIM_SAMPLE_HZ) / 1000));
    ok('the drawing was stepped at 12Hz for its own length',
      fs.readdirSync(framesDir).filter((f) => /^a01_\d{3}\.png$/.test(f)).length === steps + 1,
      `${steps + 1} frames expected`);
    ok('the still scene keeps its single png', fs.existsSync(path.join(framesDir, 'scene-02.png')));

    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1', out.outFile], { encoding: 'utf8' });
    const real = Number(probe.stdout.trim());
    ok('the mp4 really lasts that long',
      Math.abs(real * 1000 - out.durationMs) < 400, `${real}s vs ${out.durationMs / 1000}s`);
  });
}

report('shorts');

group('the renderer outputs the vertical frames');
const html = buildShortsHtml({ plan, size: { width: 1080, height: 1920 } });
ok('every scene becomes a frame', (html.match(/class="frame"/g) || []).length === plan.scenes.length);
ok('the hook frame exists', /class="scene hook\b/.test(html));
ok('the loop frame exists', /class="scene loop-frame\b/.test(html));
ok('the captions render', /class="caption"/.test(html));

group('a photo scene shows a real photograph');
const photoPlan = normalizeShortsPlan({
  title: 'A photographed short',
  aspect: '9:16',
  scenes: [
    {
      id: 'dish', dur: 2000, text: 'a dish resting', caption: 'the dish',
      visual: { kind: 'photo', src: 'photos/dish.jpg', prompt: 'a dish resting' },
      motion: { type: 'zoom-in' },
    },
  ],
});
ok('a photo plan validates', validateShortsPlan(photoPlan).ok);
const badPhoto = normalizeShortsPlan({
  title: 'x',
  scenes: [{ id: 'p', visual: { kind: 'photo', src: 'dish.jpg' } }],
});
ok('a photo src outside photos/ is refused', !validateShortsPlan(badPhoto).ok);

const photoHtml = buildShortsHtml({
  plan: photoPlan, size: { width: 1080, height: 1920 },
  credits: ['Test kitchen — CC0 (dish.jpg)'],
});
ok('the photo is full bleed', /class="scene photo /.test(photoHtml));
ok('the photo href climbs out of the work dir', /src="\.\.\/photos\/dish\.jpg"/.test(photoHtml));
ok('the credits ride the last frame', /class="credits"/.test(photoHtml) && /Test kitchen/.test(photoHtml));

report('shorts');
