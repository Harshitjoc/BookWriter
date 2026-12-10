/**
 * skills.mjs - bridges the shorts pipeline to generative video skills.
 *
 * Two integration modes:
 *   1. Generative clips (Seedance, Veo via `belt` CLI)
 *      inserted into the FFmpeg timeline in place of Playwright screenshots.
 *   2. Programmatic renderers (Remotion, HyperFrames) replacing the FFmpeg path.
 *
 * All generative paths are gated behind `--gen-video` / `--renderer`. When the
 * `belt` CLI is missing, not logged in, or the flag is absent, the existing
 * offline FFmpeg path runs unchanged.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { writeFileRetry, removeRetry } from '../lib/write-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');

const DEFAULT_GEN_MODEL = 'bytedance/seedance-2-0';
const GEN_MODELS = new Set([
  'bytedance/seedance-2-0',
  'google/veo-2',
]);

export { DEFAULT_GEN_MODEL, GEN_MODELS, ROOT };

/** Where generated clips land before compositing. */
export function genWorkDir(workDir) {
  const d = path.join(workDir, 'gen');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Belt CLI availability. */
export function whichBelt() {
  const r = spawnSync('belt', ['--version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
}

/** Belt login status (cheap probe: `belt app list` exits non-zero when not authed). */
export function beltAuthenticated() {
  const r = spawnSync('belt', ['app', 'list'], { encoding: 'utf8' });
  return r.status === 0;
}

/**
 * Run `belt app run <model> --input <json>`. Returns the parsed JSON result,
 * or throws with a clear message when belt is missing / not authed / errors.
 */
export function beltAppRun(model, input, { timeoutMs = 300000, prechecked = false } = {}) {
  if (!prechecked && !whichBelt()) {
    throw new Error(
      'belt CLI is not installed. Install it from inference.sh (https://cli.inference.sh) and run `belt login`, '
      + 'or run without --gen-video to use the offline FFmpeg path.',
    );
  }
  if (!prechecked && !beltAuthenticated()) {
    throw new Error(
      'belt is not authenticated. Run `belt login` with an inference.sh API key, '
      + 'or run without --gen-video to use the offline FFmpeg path.',
    );
  }
  const inputJson = JSON.stringify(input);
  const inputFile = path.join(os.tmpdir(), `belt-input-${process.pid}-${Date.now()}.json`);
  writeFileRetry(inputFile, inputJson, 'utf8');
  try {
    const r = spawnSync('belt', [
      'app', 'run', model,
      '--input', inputFile,
      '--json',
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: timeoutMs });
    if (r.error) {
      throw new Error(`belt app run ${model} failed to start: ${r.error.message}`);
    }
    if (r.status !== 0) {
      const tail = String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-6).join('\n');
      throw new Error(`belt app run ${model} exited ${r.status}\n${tail}`);
    }
    try { return JSON.parse(r.stdout || '{}'); } catch { return { raw: r.stdout }; }
  } finally {
    removeRetry(inputFile, { force: true });
  }
}

/** Download a URL to a destination file. Returns the destination path.
 *
 *  Uses fetch so CDN redirects (302 to a signed bucket URL) are followed; the
 *  old http.get path treated every 3xx as a hard failure, which is exactly what
 *  most video hosts return. A partial file is removed on failure so the next
 *  run cannot composite a truncated clip.
 */
export async function downloadClip(url, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5 * 60 * 1000);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
    if (!res.ok || !res.body) {
      throw new Error(`download ${url} failed with HTTP ${res.status}`);
    }
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
    return dest;
  } catch (e) {
    removeRetry(dest, { force: true });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build a video-generation prompt for one scene from the YouTube format DNA.
 * `formatDna` carries structure/timing/captions/reference so the prompt stays
 * on-format for the book's chosen YouTube style.
 */
export function buildScenePrompt(scene, formatDna) {
  const parts = [];
  const { text, caption, visual } = scene;
  const subject = caption || text || visual?.text || scene.title || '';
  parts.push(subject);
  if (formatDna?.structure) parts.push(`Structure: ${formatDna.structure}`);
  if (formatDna?.captions) parts.push(`Caption style: ${formatDna.captions}`);
  const ref = formatDna?.reference?.url || formatDna?.reference;
  if (ref) parts.push(`Reference: ${ref}`);
  const motion = scene.motion?.type;
  if (motion) parts.push(`Camera motion: ${motion}`);
  return parts.join('. ').replace(/\s+/g, ' ').trim();
}

/**
 * Generate one clip per scene using `belt app run <model>`, download each to
 * the gen work dir, and return an array indexed by scene position. Entries are
 * null where generation is skipped (offline, belt missing, or scene lacks text).
 * Respects `maxGenSeconds` as a per-model cost guard (best-effort: models that
 * report duration get skipped if over budget).
 */
export async function generateClips(plan, {
  model = DEFAULT_GEN_MODEL,
  maxGenSeconds = null,
  log = () => {},
  workDir,
} = {}) {
  const scenes = plan.scenes || [];
  const dir = genWorkDir(workDir);
  const clips = new Array(scenes.length).fill(null);

  if (!whichBelt()) {
    log('[gen-video] belt CLI not found; skipping generative clips (offline path)');
    return clips;
  }
  if (!beltAuthenticated()) {
    log('[gen-video] belt not authenticated (`belt login`); skipping generative clips');
    return clips;
  }

  let spentSeconds = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (!scene.text && !scene.caption && !scene.visual?.text) continue;
    if (maxGenSeconds != null && spentSeconds >= maxGenSeconds) {
      log(`[gen-video] budget of ${maxGenSeconds}s reached; skipping remaining scenes`);
      break;
    }
    const prompt = buildScenePrompt(scene, plan.formatDna || plan.trend || {});
    log(`[gen-video] scene ${i + 1}/${scenes.length}: ${prompt.slice(0, 90)}`);
    try {
      const result = await Promise.resolve()
        .then(() => beltAppRun(model, { prompt, generate_audio: false, aspect_ratio: '9:16' }, { prechecked: true }));
      const clipUrl = result?.video_url || result?.url || result?.output?.video_url || result?.output?.url;
      if (!clipUrl) {
        log(`[gen-video] scene ${i + 1}: no video URL in belt result`);
        continue;
      }
      /* Some models return no duration. Fall back to the scene's own planned
         length so --max-gen-seconds still means something. */
      const dur = Number(result?.duration ?? result?.output?.duration ?? 0);
      const cost = dur > 0 ? dur : Math.max(1, Math.round((Number(scene.dur) || 2000) / 1000));
      if (maxGenSeconds != null && spentSeconds + cost > maxGenSeconds) {
        log(`[gen-video] scene ${i + 1}: would exceed ${maxGenSeconds}s budget; skipping`);
        continue;
      }
      const out = path.join(dir, `gen-scene-${String(i + 1).padStart(2, '0')}.mp4`);
      await downloadClip(clipUrl, out);
      clips[i] = out;
      spentSeconds += cost;
      log(`[gen-video] scene ${i + 1}: clip saved (${dur || '?'}s, spent ${spentSeconds}s)`);
    } catch (e) {
      log(`[gen-video] scene ${i + 1}: generation skipped (${e.message.split('\n')[0]})`);
    }
  }
  return clips;
}
