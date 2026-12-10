import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildShortsHtml, buildShortsMotionCss } from './renderer.mjs';
import { getSfxPath, ensureSfxBank, pickSfxForScene } from './sfx-bank.mjs';
import { speak, writeTtsScript } from './voice.mjs';
import { writeFileRetry, removeRetry } from '../lib/write-file.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const FILM_MOTION = path.join(ROOT, 'src', 'engine', 'motion', 'film-motion.js');
const pad2 = (n) => String(n).padStart(2, '0');

/* Animated scenes are captured this many times a second, then played back at
   their own tempo — the same budget films use, so a short's drawing is stepped
   the same way a film's is. */
export const ANIM_SAMPLE_HZ = 12;

function ff(args, { ffmpeg = 'ffmpeg' } = {}) {
  const r = spawnSync(ffmpeg, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.error) throw new Error(`ffmpeg could not run: ${r.error.message}`);
  if (r.status !== 0) {
    const tail = String(r.stderr || '').trim().split(/\r?\n/).slice(-8).join('\n');
    throw new Error(`ffmpeg failed (${r.status})\n${tail}`);
  }
  return r;
}

function writeConcat(file, files) {
  const lines = files.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
  writeFileRetry(file, `${lines.join('\n')}\n`, 'utf8');
}

function videoFilter({ motion, frames, fps, size, isFirst, isLast, loopable, durMs }) {
  const { width: w, height: h } = size;
  const type = motion?.type || 'zoom-in';
  const rate = 0.0012;
  const lastFrame = Math.max(1, frames - 1);
  let zoom = '1.0';
  let x = 'iw/2-(iw/zoom/2)';
  let y = 'ih/2-(ih/zoom/2)';

  if (type === 'zoom-in' || type === 'fade-in') {
    zoom = `min(1.0+${rate}*on,1.18)`;
  } else if (type === 'zoom-out') {
    zoom = `max(1.18-${rate}*on,1.0)`;
  } else if (type === 'pan-right') {
    zoom = '1.12';
    x = `(iw-iw/zoom)*on/${lastFrame}`;
  } else if (type === 'pan-left') {
    zoom = '1.12';
    x = `(iw-iw/zoom)*(1-on/${lastFrame})`;
  }

  const filters = [];
  if (type === 'none') {
    filters.push(`scale=${w}:${h}`);
  } else {
    filters.push(`zoompan=z='${zoom}':x='${x}':y='${y}':d=${frames}:s=${w}x${h}:fps=${fps}`);
  }
  if (isFirst || type === 'fade-in') filters.push('fade=t=in:st=0:d=0.22');
  if (isLast && !loopable) {
    const start = Math.max(0, (durMs / 1000) - 0.3);
    filters.push(`fade=t=out:st=${start.toFixed(3)}:d=0.25`);
  }
  filters.push('format=yuv420p');
  return filters.join(',');
}

async function captureFrames({ htmlFile, framesDir, size, count }) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });
    await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({
      content: '*,*::before,*::after{animation:none!important;transition:none!important;transform:none!important}',
    });
    await page.waitForTimeout(120);
    const frames = page.locator('.frame');
    const found = await frames.count();
    if (found !== count) throw new Error(`the shorts page has ${found} frames for ${count} scenes`);
    const files = [];
    for (let i = 0; i < count; i++) {
      const file = path.join(framesDir, `scene-${pad2(i + 1)}.png`);
      await frames.nth(i).screenshot({ path: file, animations: 'disabled' });
      files.push(file);
    }
    await page.close();
    return files;
  } finally {
    await browser.close();
  }
}

function renderClip({ image, out, durMs, fps, size, motion, isFirst, isLast, loopable, fadeIn = false }) {
  const frames = Math.max(1, Math.round((durMs / 1000) * fps));
  const filter = videoFilter({
    motion: fadeIn ? { type: 'fade-in' } : motion,
    frames, fps, size, isFirst, isLast, loopable, durMs,
  });
  ff([
    '-y', '-loop', '1', '-framerate', String(fps), '-i', image,
    '-vf', filter, '-frames:v', String(frames), '-r', String(fps),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-pix_fmt', 'yuv420p', out,
  ]);
}

/* An animated scene arrives as a numbered png sequence played at its capture
   rate; the drawing's own motion replaces the zoompan a still gets. */
function renderClipSequence({ pattern, out, durMs, fps, size, sampleHz, isFirst, isLast, loopable }) {
  const { width: w, height: h } = size;
  const frames = Math.max(1, Math.round((durMs / 1000) * fps));
  const filters = [`scale=${w}:${h},setsar=1`];
  if (isFirst) filters.push('fade=t=in:st=0:d=0.22');
  if (isLast && !loopable) {
    const start = Math.max(0, (durMs / 1000) - 0.3);
    filters.push(`fade=t=out:st=${start.toFixed(3)}:d=0.25`);
  }
  filters.push('format=yuv420p');
  ff([
    '-y', '-framerate', String(sampleHz), '-start_number', '0', '-i', pattern,
    '-vf', filters.join(','), '-frames:v', String(frames), '-r', String(fps),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-pix_fmt', 'yuv420p', out,
  ]);
}

function renderGenClip({ genClip, out, durMs, fps, size, isFirst, isLast, loopable }) {
  const { width: w, height: h } = size;
  const frames = Math.max(1, Math.round((durMs / 1000) * fps));
  const filters = [`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}`];
  if (isFirst) filters.push('fade=t=in:st=0:d=0.22');
  if (isLast && !loopable) {
    const start = Math.max(0, (durMs / 1000) - 0.3);
    filters.push(`fade=t=out:st=${start.toFixed(3)}:d=0.25`);
  }
  filters.push('format=yuv420p');
  ff([
    /* A generated take is often shorter than its scene; loop it so the cut
       never ends early and the concat timeline stays in sync. */
    '-y', '-stream_loop', '-1', '-i', genClip,
    '-vf', filters.join(','),
    '-frames:v', String(frames), '-r', String(fps),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
    out,
  ]);
}

function makeSceneAudio({ index, durMs, voiceFile, sfxFile, workDir }) {
  const tag = pad2(index + 1);
  const dur = (durMs / 1000).toFixed(3);
  const base = path.join(workDir, `audio-${tag}-base.wav`);
  const audio = path.join(workDir, `audio-${tag}.wav`);
  if (voiceFile) {
    ff(['-y', '-i', voiceFile, '-af', `adelay=180|180,apad=whole_dur=${dur},atrim=0:${dur}`, '-ar', '48000', '-ac', '1', base]);
  } else {
    ff(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', dur, '-ar', '48000', '-ac', '1', base]);
  }
  if (sfxFile) {
    ff([
      '-y', '-i', base, '-i', sfxFile, '-filter_complex',
      '[1:a]volume=0.55[s];[0:a][s]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[out]',
      '-map', '[out]', '-t', dur, '-ar', '48000', '-ac', '1', audio,
    ]);
  } else {
    fs.copyFileSync(base, audio);
  }
  return audio;
}

/* Animated scenes are stepped through their measured length one seek at a
   time — the same deterministic pause films use, so a scene's drawing moves
   for as long as its words do. Stills for every scene are captured first
   (animations frozen); this pass re-opens the page with the motion runtime
   live and walks only the frames that declare one. */
async function captureAnimatedFrames({ htmlFile, framesDir, size, scenes, durations, log }) {
  const steps = new Map();
  const animated = [];
  scenes.forEach((s, i) => { if (s.visual?.art?.animate) animated.push(i); });
  if (!animated.length) return steps;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });
    await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => window.__filmReady === true);
    await page.waitForTimeout(120);
    const frames = await page.$$('.frame');
    for (const i of animated) {
      const durMs = durations[i];
      const n = Math.max(8, Math.ceil((durMs * ANIM_SAMPLE_HZ) / 1000));
      for (let k = 0; k <= n; k++) {
        const t = Math.round((k * durMs) / n);
        await page.evaluate(({ el, tMs }) => window.__filmSeek(el, tMs), { el: frames[i], tMs: t });
        await frames[i].screenshot({
          path: path.join(framesDir, `a${pad2(i + 1)}_${String(k).padStart(3, '0')}.png`),
        });
      }
      steps.set(i, n);
      log(`scene ${i + 1}: animated, ${n + 1} steps at ${ANIM_SAMPLE_HZ}Hz`);
    }
    await page.close();
  } finally {
    await browser.close();
  }
  return steps;
}

export async function renderShorts({
  plan, size, workDir, outFile, silent = false, sfx = true, voice = 'auto',
  genClips = null, credits = [], log = () => {},
}) {
  removeRetry(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  const framesDir = path.join(workDir, 'frames');
  const clipsDir = path.join(workDir, 'clips');
  fs.mkdirSync(framesDir, { recursive: true });
  fs.mkdirSync(clipsDir, { recursive: true });

  const htmlFile = path.join(workDir, 'shorts.html');
  const cssFile = path.join(workDir, 'shorts-motion.css');
  const fontsCss = path.join(ROOT, 'src', 'engine', 'fonts', 'fonts.css');
  const fontsHref = path.relative(workDir, fontsCss).split(path.sep).join('/')
    .split('/').map((p) => (p === '..' ? '..' : encodeURIComponent(p))).join('/');
  writeFileRetry(cssFile, buildShortsMotionCss({ fontsCssHref: fontsHref }), 'utf8');

  const scenes = plan.scenes || [];
  log(`${scenes.length} scenes, ${size.width}x${size.height} @ ${plan.fps || 30}fps`);

  let usingVoice = !silent;
  const voiceFiles = new Array(scenes.length).fill(null);
  const voiceMs = new Array(scenes.length).fill(0);
  if (usingVoice) {
    const script = writeTtsScript(workDir);
    for (let i = 0; i < scenes.length; i++) {
      const text = scenes[i].narration;
      if (!text) continue;
      const file = path.join(workDir, `voice-${pad2(i + 1)}.wav`);
      try {
        voiceMs[i] = speak({ text, outFile: file, voice, script, cwd: workDir });
        voiceFiles[i] = file;
      } catch (e) {
        if (voice !== 'auto') throw e;
        log(`voice unavailable (${e.message.split('\n')[0]}); rendering silent`);
        usingVoice = false;
        break;
      }
    }
  }

  /* Time the voice first: an animated scene needs its measured length before
     a frame exists, so the drawing can be stretched to the words. */
  const durations = scenes.map((s, i) => {
    let d = Math.max(200, Number(s.dur) || 2000);
    if (usingVoice && voiceMs[i]) d = Math.max(d, voiceMs[i] + 320);
    return Math.round(d / 10) * 10;
  });

  const animScenes = scenes.some((s) => s.visual?.art?.animate);
  let motionHref = null;
  if (animScenes) {
    motionHref = path.relative(workDir, FILM_MOTION).split(path.sep).join('/')
      .split('/').map((p) => (p === '..' ? '..' : encodeURIComponent(p))).join('/');
  }
  writeFileRetry(htmlFile, buildShortsHtml({ plan, size, motionHref, timings: durations, credits }), 'utf8');

  const frameFiles = await captureFrames({ htmlFile, framesDir, size, count: scenes.length });
  const animSteps = await captureAnimatedFrames({
    htmlFile, framesDir, size, scenes, durations, log,
  });

  const sfxDir = path.join(workDir, 'sfx');
  if (sfx) ensureSfxBank(sfxDir);

  const clipFiles = [];
  const audioFiles = [];
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const clip = path.join(clipsDir, `clip-${pad2(i + 1)}.mp4`);
    const genClip = genClips && genClips[i];
    const steps = animSteps.get(i);
    if (genClip) {
      renderGenClip({
        genClip, out: clip, durMs: durations[i], fps: plan.fps || 30, size,
        isFirst: i === 0, isLast: i === scenes.length - 1,
        loopable: plan.loopable !== false,
      });
    } else if (steps) {
      renderClipSequence({
        pattern: path.join(framesDir, `a${pad2(i + 1)}_%03d.png`),
        out: clip, durMs: durations[i], fps: plan.fps || 30, size,
        sampleHz: ANIM_SAMPLE_HZ,
        isFirst: i === 0, isLast: i === scenes.length - 1,
        loopable: plan.loopable !== false,
      });
    } else {
      renderClip({
        image: frameFiles[i], out: clip, durMs: durations[i], fps: plan.fps || 30,
        size, motion: scene.motion, isFirst: i === 0, isLast: i === scenes.length - 1,
        loopable: plan.loopable !== false,
      });
    }
    clipFiles.push(clip);

    const sfxName = sfx ? pickSfxForScene(scene) : null;
    const sfxFile = sfxName ? getSfxPath(sfxName, sfxDir) : null;
    audioFiles.push(makeSceneAudio({
      index: i, durMs: durations[i], voiceFile: voiceFiles[i], sfxFile, workDir,
    }));
  }

  if (plan.loopable !== false) {
    const loopMs = 600;
    const loopImage = path.join(workDir, 'loop.png');
    fs.copyFileSync(frameFiles[0], loopImage);
    const loopClip = path.join(clipsDir, 'clip-loop.mp4');
    renderClip({
      image: loopImage, out: loopClip, durMs: loopMs, fps: plan.fps || 30, size,
      motion: { type: 'zoom-out' }, isFirst: false, isLast: false, loopable: true, fadeIn: true,
    });
    clipFiles.push(loopClip);
    const loopAudio = path.join(workDir, 'audio-loop.wav');
    ff(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(loopMs / 1000), '-ar', '48000', '-ac', '1', loopAudio]);
    audioFiles.push(loopAudio);
  }

  const videoList = path.join(workDir, 'video-list.txt');
  const audioList = path.join(workDir, 'audio-list.txt');
  writeConcat(videoList, clipFiles);
  writeConcat(audioList, audioFiles);

  const video = path.join(workDir, 'video.mp4');
  const audio = path.join(workDir, 'audio.wav');
  ff(['-y', '-f', 'concat', '-safe', '0', '-i', videoList, '-c', 'copy', video]);
  ff(['-y', '-f', 'concat', '-safe', '0', '-i', audioList, '-c:a', 'pcm_s16le', audio]);

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  ff([
    '-y', '-i', video, '-i', audio, '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', outFile,
  ]);

  const totalMs = durations.reduce((sum, d) => sum + d, 0) + (plan.loopable !== false ? 600 : 0);
  return {
    outFile,
    durationMs: totalMs,
    scenes: scenes.length,
    size,
    voice: usingVoice,
    sfx,
    loopable: plan.loopable !== false,
    workDir,
  };
}
