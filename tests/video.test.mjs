/* ==========================================================================
   video.test.mjs  -  a storyboard becomes a video without touching the book
   --------------------------------------------------------------------------
   The unit half pins the arithmetic: timing, SRT, escaping, and the rule that
   an unlabelled drawing carries no invented words. The last half runs the real
   tool on a scratch book, silent, at 320px, and reads the finished mp4 with
   ffprobe. No network, no SAPI, no real book.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ok, group, report, withScratch, safeRm, writeFileRetry, ROOT, SCRATCH } from './harness.mjs';
import {
  videoSize, titleSize, withoutLabels, sceneTiming, srtTime, buildSrt,
  visualMarkup, buildFilmHtml, writeWhooshWav, readWavDurationMs,
  makeVideo, sceneFfmpegArgs, LEAD_MS,
} from '../src/engine/tools/make-video.mjs';
import { compileFigure, exampleSpec as figureExample, FIGURE_KINDS } from '../src/engine/tools/figures.mjs';
import { compileDiagram, exampleSpec as diagramExample, KINDS as DIAGRAM_KINDS } from '../src/engine/tools/diagram.mjs';

const LOOK = {
  paper: '#FAFAFC', ink: '#1A1A2E', muted: '#5B6472', accent: '#6366F1',
  signal: '#0D9488', bodyFont: 'Inter, system-ui, sans-serif',
  titleFont: '"Space Grotesk", Inter, system-ui, sans-serif', titleWeight: '600',
};

const scene = (over = {}) => ({
  id: 's1',
  narration: 'A line that is long enough to film.',
  caption: 'A short caption.',
  visual: { kind: 'title' },
  holdMs: 600,
  transition: 'cut',
  ...over,
});

group('an aspect is a promise about pixels');
const landscape = videoSize('16:9');
const portrait = videoSize('9:16');
const small = videoSize('16:9', 320);
ok('16:9 is 1920 by 1080', landscape.width === 1920 && landscape.height === 1080);
ok('9:16 is 1080 by 1920', portrait.width === 1080 && portrait.height === 1920);
ok('a width override keeps the ratio', small.width === 320 && small.height === 180, `${small.width}x${small.height}`);
ok('an unknown aspect falls back to 16:9', videoSize('7:3').width === 1920);

group('a title is sized to the frame it sits in');
ok('a short title is larger than a long one',
  titleSize('Short', landscape) > titleSize('A title that keeps going and going and going and going', landscape));
ok('a long title stays inside the frame', titleSize('x'.repeat(120), portrait) < portrait.width * 0.06);

group('an example drawing loses its words, never its shape');
for (const kind of FIGURE_KINDS) {
  const plain = withoutLabels(compileFigure(figureExample(kind)));
  ok(`figure ${kind} strips its example words`, !/<text\b/.test(plain) && /<svg/.test(plain));
}
for (const kind of DIAGRAM_KINDS) {
  const plain = withoutLabels(compileDiagram(diagramExample(kind)));
  ok(`diagram ${kind} strips its example words`, !/<text\b/.test(plain) && /<svg/.test(plain));
}
ok('the drawing itself survives', /<svg/.test(withoutLabels('<svg><rect/></svg><text>x</text>')));

group('the voice is the measurement, the words are the estimate');
const cut = sceneTiming(scene(), { narrationMs: 3000 });
ok('a cut starts instantly', cut.leadMs === 0);
ok('a cut is narration plus hold', cut.sceneMs === 3600, String(cut.sceneMs));
const fade = sceneTiming(scene({ transition: 'fade' }), { narrationMs: 3000 });
ok('a fade adds its lead in', fade.leadMs === LEAD_MS && fade.sceneMs === 4000, String(fade.sceneMs));
const tiny = sceneTiming(scene({ transition: 'fade' }), { narrationMs: 200 });
ok('no scene is shorter than the minimum', tiny.sceneMs >= 1200, String(tiny.sceneMs));
const silent = sceneTiming(scene({ transition: 'fade', narration: 'one two three four five six seven eight nine ten' }), { silent: true });
ok('silent pacing comes from the word count', silent.sceneMs === 400 + 600 + 4000, String(silent.sceneMs));
ok('a missing hold gets the default', sceneTiming(scene({ holdMs: undefined }), { narrationMs: 1000 }).holdMs === 600);

group('a voiced scene addresses the right ffmpeg inputs');
{
  const base = {
    frame: 'f01.png', out: 's01.mp4', size: { width: 320, height: 180 }, fps: 30,
    timing: { leadMs: LEAD_MS, sceneMs: 4000 }, transition: 'fade',
    paper: '#FAFAFC', audio: 's01.wav',
  };
  const graphOf = (opts) => {
    const args = sceneFfmpegArgs({ ...base, ...opts });
    return { args, graph: args[args.indexOf('-filter_complex') + 1] };
  };

  const still = graphOf({});
  ok('the frame is input 0', /\[0:v\]scale/.test(still.graph));
  ok('the narration is input 1, not the frame', /\[1:a\]aresample/.test(still.graph) && !/\[0:a\]/.test(still.graph));
  ok('the frame really comes before the wav on the command line',
    still.args.indexOf('f01.png') < still.args.indexOf('s01.wav'));

  const fx = graphOf({ sfx: 'whoosh.wav' });
  ok('the sound effect is input 2', /\[2:a\]aresample/.test(fx.graph));
  ok('the narration stays input 1 beside it', /\[1:a\]aresample/.test(fx.graph));

  const draw = graphOf({ transition: 'draw' });
  ok('a draw-on colour plate takes input 1', /\[1:v\]scale/.test(draw.graph));
  ok('the narration moves after it, to input 2', /\[2:a\]aresample/.test(draw.graph));

  const animated = graphOf({ steps: 12 });
  ok('a numbered png sequence keeps the same input order',
    /\[0:v\]scale/.test(animated.graph) && /\[1:a\]aresample/.test(animated.graph));
  ok('a numbered sequence is read at its capture rate',
    animated.args.includes('-framerate') && animated.args.includes('12'));

  const quiet = graphOf({ audio: null });
  ok('a silent scene maps no audio at all', !/\[\d+:a\]/.test(quiet.graph) && quiet.args.includes('-an'));
}

group('captions are timecode, not prose');
ok('zero is a legal timecode', srtTime(0) === '00:00:00,000', srtTime(0));
ok('hours, minutes, seconds and millis', srtTime(3723456) === '01:02:03,456', srtTime(3723456));
const srt = buildSrt([
  { startMs: 0, endMs: 1200, text: 'first line' },
  { startMs: 1200, endMs: 3400, text: 'second\nline' },
]);
ok('one numbered cue per scene', /^1\n/.test(srt) && /\n2\n/.test(srt));
ok('the arrow is SRT, not ASCII', srt.includes(' --> '));
ok('a newline in a caption is flattened', srt.includes('second line'));

group('a frame draws only what the storyboard named');
const title = visualMarkup({ ...scene(), filmTitle: 'A <script> title' }, { bookTitle: 'The Book' });
ok('the title is escaped', title.includes('A &lt;script&gt; title') && !title.includes('<script>'));
ok('the book is named when it differs', title.includes('The Book'));
const page = visualMarkup(scene({ visual: { kind: 'page', page: 3 } }));
ok('a page points at its own screenshot', page.includes('frames/page-3.png'));
const figBare = visualMarkup(scene({ visual: { kind: 'figure', figure: 'isoStack' } }));
ok('a bare figure is unlabelled', !/<text\b/.test(figBare) && /<svg/.test(figBare));
const figSpec = visualMarkup(scene({ visual: { kind: 'figure', figure: 'isoStack', spec: figureExample('isoStack') } }));
ok('a specified figure keeps its labels', /<text\b/.test(figSpec));
const diaBare = visualMarkup(scene({ visual: { kind: 'diagram', shape: 'pipeline' } }));
ok('a bare diagram is unlabelled', !/<text\b/.test(diaBare) && /<svg/.test(diaBare));
const diaSpec = visualMarkup(scene({ visual: { kind: 'diagram', shape: 'pipeline', spec: diagramExample('pipeline') } }));
ok('a specified diagram keeps its labels', /<text\b/.test(diaSpec));

group('the film is one html document with one frame per scene');
const board = {
  title: 'A test video', aspect: '16:9', fps: 30, voice: 'auto', music: 'none',
  scenes: [
    scene({ id: 'open' }),
    scene({ id: 'page', visual: { kind: 'page', page: 2 } }),
  ],
};
const visuals = board.scenes.map((s, i) => visualMarkup(s, { bookTitle: 'The Book', index: i }));
const film = buildFilmHtml({
  board, look: LOOK, size: small, visuals, captions: true, cssHref: '../../../src/engine/film.css',
});
ok('the frame is the size it promised', film.includes('--frame-w:320px') && film.includes('--frame-h:180px'));
ok('both scenes are present, in order', film.indexOf('data-scene="open"') < film.indexOf('data-scene="page"'));
ok('the caption is burned in', (film.match(/class="film-caption"/g) || []).length === 2);
ok('the engine stylesheet is linked', /film\.css/.test(film));
ok('a film is not a program', !/<script\b/i.test(film));
const bare = buildFilmHtml({ board, look: LOOK, size: small, visuals, captions: false, cssHref: 'x.css' });
ok('captions can be left out', !/film-caption/.test(bare));

group('the transition sound is generated, not sampled');
const tmp = path.join(ROOT, '.scratch');
fs.mkdirSync(tmp, { recursive: true });
const sfx = path.join(tmp, 'whoosh-test.wav');
writeWhooshWav(sfx);
const sfxMs = readWavDurationMs(sfx);
ok('a whoosh is a real wav', fs.readFileSync(sfx).toString('ascii', 0, 4) === 'RIFF');
ok('and lasts about a third of a second', sfxMs >= 300 && sfxMs <= 340, `${sfxMs}ms`);
safeRm(sfx, { force: true });

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
const hasFfprobe = spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0;

group('a silent storyboard films end to end');
ok('ffmpeg is installed', hasFfmpeg);
ok('ffprobe is installed', hasFfprobe);

if (hasFfmpeg && hasFfprobe) {
  await withScratch(async () => {
    const bookDir = path.join(ROOT, 'books', SCRATCH);
    const plan = {
      title: 'A test video',
      aspect: '16:9',
      fps: 24,
      voice: 'auto',
      scenes: [
        {
          id: 'open', narration: 'This is how a short book video opens.',
          caption: 'A short book video.', visual: { kind: 'title' }, holdMs: 300, transition: 'cut',
        },
        {
          id: 'page', narration: 'Here is a page from the book, exactly as it prints.',
          caption: 'A real page.', visual: { kind: 'page', page: 5 }, holdMs: 400, transition: 'fade',
        },
        {
          id: 'figure', narration: 'The drawing carries the shape, the voice carries the words.',
          caption: 'Shape without invented labels.', visual: { kind: 'figure', figure: 'isoStack' },
          holdMs: 300, transition: 'draw',
        },
      ],
    };
    writeFileRetry(path.join(bookDir, 'storyboard.json'), JSON.stringify(plan, null, 2));

    let result;
    try {
      result = await makeVideo({ bookDir, silent: true, width: 320, captions: true });
    } catch (e) {
      ok('the video was made', false, e.message);
      return;
    }
    ok('the video was made', fs.existsSync(result.out), path.relative(ROOT, result.out));
    const head = fs.readFileSync(result.out).subarray(4, 8).toString('ascii');
    ok('it is an mp4', head === 'ftyp', head);
    ok('it has weight', fs.statSync(result.out).size > 20_000, `${fs.statSync(result.out).size} bytes`);
    ok('one clip per scene', result.scenes.length === 3);
    ok('the duration is the sum of the scenes',
      result.durationMs === result.scenes.reduce((sum, s) => sum + s.ms, 0));
    const srtText = fs.readFileSync(result.srt, 'utf8');
    ok('the captions are on disk', /A short book video\./.test(srtText) && /A real page\./.test(srtText));
    ok('every scene has a still',
      [1, 2, 3].every((n) => fs.existsSync(path.join(result.workDir, 'frames', `f${String(n).padStart(2, '0')}.png`))));
    ok('the book page was photographed',
      fs.existsSync(path.join(result.workDir, 'frames', 'page-5.png')));
    ok('the film document stays for inspection',
      /data-scene="figure"/.test(fs.readFileSync(result.filmHtml, 'utf8')));
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1', result.out], { encoding: 'utf8' });
    const real = Number(probe.stdout.trim());
    ok('the mp4 really lasts that long',
      Math.abs(real * 1000 - result.durationMs) < 400, `${real}s vs ${result.durationMs / 1000}s`);

    const bad = {
      ...plan,
      scenes: [plan.scenes[0], { ...plan.scenes[1], visual: { kind: 'page', page: 99 } }],
    };
    const badPath = path.join(bookDir, 'bad-storyboard.json');
    writeFileRetry(badPath, JSON.stringify(bad, null, 2));
    let refused = '';
    try { await makeVideo({ bookDir, storyboardPath: badPath, silent: true, width: 320 }); }
    catch (e) { refused = e.message; }
    ok('a page past the end is refused before a frame', /did not validate/.test(refused) && /page 99/.test(refused), refused);
  });
}

group('an animated scene is stepped, then played');

if (hasFfmpeg && hasFfprobe) {
  await withScratch(async () => {
    const bookDir = path.join(ROOT, 'books', SCRATCH);
    const plan = {
      title: 'A moving test video',
      aspect: '16:9',
      fps: 24,
      voice: 'auto',
      scenes: [
        {
          id: 'open', narration: 'This scene stays perfectly still.',
          caption: 'A still card.', visual: { kind: 'title' }, holdMs: 300, transition: 'cut',
        },
        {
          id: 'wave', narration: 'The figure waves at the reader, in place.',
          caption: 'A wave, in place.', visual: { kind: 'figure', figure: 'stickPose', animate: 'wave' },
          holdMs: 300, transition: 'cut',
        },
        {
          id: 'draw', narration: 'The diagram draws itself on, line by line.',
          caption: 'Drawn, not invented.', visual: { kind: 'diagram', shape: 'row', animate: 'draw' },
          holdMs: 300, transition: 'cut',
        },
      ],
    };
    writeFileRetry(path.join(bookDir, 'storyboard.json'), JSON.stringify(plan, null, 2));

    let first;
    try { first = await makeVideo({ bookDir, silent: true, width: 320, captions: true }); }
    catch (e) { ok('the animated video was made', false, e.message); return; }
    ok('the animated video was made', fs.existsSync(first.out), path.relative(ROOT, first.out));
    ok('it is an mp4', fs.readFileSync(first.out).subarray(4, 8).toString('ascii') === 'ftyp');
    ok('one clip per scene', first.scenes.length === 3);
    ok('the duration is the sum of the scenes',
      first.durationMs === first.scenes.reduce((sum, s) => sum + s.ms, 0));

    const filmText = fs.readFileSync(first.filmHtml, 'utf8');
    ok('the still scene carries no animation', /data-scene="open"><div class="visual title-visual"/.test(filmText));
    ok('the wave scene declares itself', /data-anim="wave"/.test(filmText));
    ok('the draw scene declares itself', /data-anim="draw"/.test(filmText));
    ok('each animated frame carries its measured length', /--scene-ms:\d+ms/.test(filmText));
    ok('the film loads the motion runtime', /film-motion\.js/.test(filmText));
    ok('a still scene keeps its single png',
      fs.existsSync(path.join(first.workDir, 'frames', 'f01.png')));

    const framesDir = path.join(first.workDir, 'frames');
    const waveMs = first.scenes[1].ms;
    const waveSteps = Math.ceil((waveMs * 12) / 1000);
    ok('the wave was stepped at 12Hz for its own length',
      fs.readdirSync(framesDir).filter((f) => /^a02_\d{3}\.png$/.test(f)).length === waveSteps + 1,
      `${waveSteps + 1} frames for ${waveMs}ms`);

    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1', first.out], { encoding: 'utf8' });
    const real = Number(probe.stdout.trim());
    ok('the mp4 really lasts that long',
      Math.abs(real * 1000 - first.durationMs) < 400, `${real}s vs ${first.durationMs / 1000}s`);

    /* The same seek must give the same pixels: film one frame aside, run the
       whole thing again, and compare the pngs byte for byte. */
    const aside = path.join(first.workDir, 'a02_000.aside.png');
    fs.copyFileSync(path.join(framesDir, 'a02_000.png'), aside);
    const second = await makeVideo({ bookDir, silent: true, width: 320, captions: true });
    ok('the second run steps identically',
      fs.readFileSync(aside).equals(
        fs.readFileSync(path.join(second.workDir, 'frames', 'a02_000.png'))));
  });
}

group('a photo scene films a real file, credited');

if (hasFfmpeg && hasFfprobe) {
  await withScratch(async () => {
    const bookDir = path.join(ROOT, 'books', SCRATCH);
    const photosDir = path.join(bookDir, 'video', 'photos');
    fs.mkdirSync(photosDir, { recursive: true });
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi',
      '-i', 'color=c=teal:s=320x180', '-frames:v', '1', path.join(photosDir, 'dish.jpg')],
      { encoding: 'utf8' });
    ok('a test photo could be made', r.status === 0, String(r.stderr));
    writeFileRetry(path.join(photosDir, 'dish.jpg.license.json'), `${JSON.stringify({
      creator: 'Test kitchen', license: 'CC0', sourceUrl: 'https://example.com/dish',
      source: 'openverse', query: 'a dish resting', fetchedAt: new Date().toISOString(),
    }, null, 2)}\n`, 'utf8');

    const plan = {
      title: 'A photo test video',
      aspect: '16:9',
      fps: 24,
      voice: 'auto',
      scenes: [
        {
          id: 'dish', narration: 'The dish rests, photographed for real.',
          caption: 'A physical subject.', visual: { kind: 'photo', src: 'photos/dish.jpg', prompt: 'a dish resting' },
          holdMs: 300, transition: 'cut',
        },
        {
          id: 'idea', narration: 'The diagram carries the idea itself.',
          caption: 'The idea, drawn.', visual: { kind: 'diagram', shape: 'row' },
          holdMs: 300, transition: 'cut',
        },
      ],
    };
    writeFileRetry(path.join(bookDir, 'storyboard.json'), JSON.stringify(plan, null, 2));

    let photo;
    try { photo = await makeVideo({ bookDir, silent: true, width: 320, captions: true }); }
    catch (e) { ok('the photo video was made', false, e.message); return; }
    ok('the photo video was made', fs.existsSync(photo.out));
    ok('it is an mp4', fs.readFileSync(photo.out).subarray(4, 8).toString('ascii') === 'ftyp');
    const filmText = fs.readFileSync(photo.filmHtml, 'utf8');
    ok('the photo is full bleed', /photo-visual/.test(filmText));
    ok('the credits ride the final frame', /film-credits/.test(filmText));
    ok('the credit names the creator', /Test kitchen/.test(filmText) && /CC0/.test(filmText));
    const photoFiles = fs.readdirSync(path.join(bookDir, 'video', 'photos'))
      .filter((f) => !f.endsWith('.terabox.uploading.cfg'));
    ok('no photo was fetched or generated', photoFiles.length === 2, photoFiles.join(', '));

    /* A file without its sidecar is refused before a frame is drawn. */
    safeRm(path.join(photosDir, 'dish.jpg.license.json'));
    writeFileRetry(path.join(bookDir, 'storyboard.json'), JSON.stringify(plan, null, 2));
    let refused = '';
    try { await makeVideo({ bookDir, silent: true, width: 320 }); }
    catch (e) { refused = e.message; }
    ok('a photo without its attribution is refused',
      /sidecar/.test(refused), refused.split('\n')[0]);
  });
}

report('VIDEO');
