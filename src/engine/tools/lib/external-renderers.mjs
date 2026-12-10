/**
 * external-renderers.mjs - optional programmatic renderers for the video tools.
 *
 * make-video.mjs and make-shorts.mjs both offered a Remotion and a HyperFrames
 * path. The two implementations were copy-pasted, and both generated code that
 * could not run (a Remotion file with no registered composition, a JSX array
 * treated as scene data, a CLI call with the composition id missing). Keeping
 * one copy here means a fix lands in both tools and the FFmpeg path stays the
 * default.
 *
 * A caller hands over a flat scene list:
 *   { text, dur }   text is the words on screen, dur is milliseconds
 *
 * The renderer only knows about text on white. Captions, motion packs and the
 * book's look are the FFmpeg path's job; these renderers exist for people who
 * want a Remotion project they can open and edit.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileRetry } from './write-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');

const COMPOSITION_ID = 'ProofpressVideo';

/* npm-installed CLIs are .cmd shims on Windows; CreateProcess does not apply
   PATHEXT, so try the shim before the bare name. */
function cliCandidates(command) {
  if (process.platform !== 'win32' || /\.(exe|cmd|bat)$/i.test(command)) return [command];
  return [`${command}.cmd`, command];
}

function runCli(command, args, options = {}) {
  let last = null;
  for (const candidate of cliCandidates(command)) {
    const r = spawnSync(candidate, args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      cwd: ROOT,
      ...options,
    });
    last = r;
    if (!r.error) return r;
  }
  return last;
}

function tailOf(result) {
  return String(result?.stderr || result?.stdout || '').trim().split(/\r?\n/).slice(-8).join('\n');
}

export function hasRemotion() {
  const r = runCli('npx', ['remotion', '--version']);
  return !!r && !r.error && r.status === 0;
}

export function hasHyperframes() {
  const direct = runCli('hyperframes', ['--version']);
  if (!direct.error && direct.status === 0) return true;
  const viaNpx = runCli('npx', ['hyperframes', '--version']);
  return !viaNpx.error && viaNpx.status === 0;
}

function normalizeScenes(scenes, fps) {
  return (scenes || [])
    .map((s) => ({
      text: String(s?.text ?? s?.narration ?? s?.caption ?? '').trim(),
      dur: Math.max(200, Number(s?.dur) || 2000),
    }))
    .filter((s) => s.text.length > 0)
    .map((s) => ({ ...s, frames: Math.max(1, Math.round((s.dur / 1000) * fps)) }));
}

function describe({ outFile, scenes, size, workDir }) {
  return {
    outFile,
    out: outFile,
    durationMs: scenes.reduce((sum, s) => sum + s.dur, 0),
    sceneCount: scenes.length,
    scenes: scenes.length,
    size,
    voice: false,
    sfx: false,
    loopable: false,
    workDir,
    bytes: fs.existsSync(outFile) ? fs.statSync(outFile).size : 0,
  };
}

function remotionSource(scenes, size, fps) {
  const data = scenes.map((s) => ({ text: s.text, dur: s.dur }));
  return `import {
  AbsoluteFill, Composition, Sequence, interpolate, registerRoot, useCurrentFrame,
} from 'remotion';

const scenes = ${JSON.stringify(data, null, 2)};
const fps = ${fps};
const width = ${size.width};
const height = ${size.height};
const sceneFrames = scenes.map((s) => Math.max(1, Math.round((s.dur / 1000) * fps)));
const totalFrames = sceneFrames.reduce((a, b) => a + b, 0);

const Scene = ({ text }) => {
  const frame = useCurrentFrame();
  const scale = 1 + 0.05 * interpolate(frame, [0, 30], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{
        transform: \`scale(\${scale})\`,
        fontSize: 56,
        fontWeight: 700,
        color: '#111827',
        textAlign: 'center',
        padding: 48,
      }}>{text}</div>
    </AbsoluteFill>
  );
};

const Main = () => {
  let from = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: '#ffffff' }}>
      {scenes.map((scene, i) => {
        const node = (
          <Sequence key={i} from={from} durationInFrames={sceneFrames[i]}>
            <Scene text={scene.text} />
          </Sequence>
        );
        from += sceneFrames[i];
        return node;
      })}
    </AbsoluteFill>
  );
};

const Root = () => (
  <Composition
    id="${COMPOSITION_ID}"
    component={Main}
    durationInFrames={totalFrames}
    fps={fps}
    width={width}
    height={height}
  />
);

registerRoot(Root);
`;
}

export function renderWithRemotion({ scenes, size, fps, workDir, outFile, log = () => {} }) {
  const fpsN = Math.max(1, Number(fps) || 30);
  const list = normalizeScenes(scenes, fpsN);
  if (!list.length) throw new Error('the remotion renderer needs at least one scene with text');

  const dir = path.join(workDir, 'remotion');
  fs.mkdirSync(dir, { recursive: true });
  const entry = path.join(dir, 'ProofpressVideo.tsx');
  writeFileRetry(entry, remotionSource(list, size, fpsN), 'utf8');

  if (!hasRemotion()) {
    throw new Error(
      'remotion CLI not found. Install Remotion (`npm install remotion @remotion/cli`) in this project, '
      + 'then rerun with --renderer remotion.',
    );
  }

  log(`[render] remotion -> ${outFile}`);
  const r = runCli('npx', [
    'remotion', 'render', entry, COMPOSITION_ID, outFile,
    '--codec', 'h264', '--overwrite',
  ]);
  if (r.error) throw new Error(`remotion render could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`remotion render failed (${r.status})\n${tailOf(r)}`);

  return describe({ outFile, scenes: list, size, workDir: dir });
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function renderWithHyperframes({ scenes, size, fps, title, workDir, outFile, log = () => {} }) {
  const fpsN = Math.max(1, Number(fps) || 30);
  const list = normalizeScenes(scenes, fpsN);
  if (!list.length) throw new Error('the hyperframes renderer needs at least one scene with text');

  const dir = path.join(workDir, 'hyperframes');
  fs.mkdirSync(dir, { recursive: true });

  const totalSec = (list.reduce((sum, s) => sum + s.dur, 0) / 1000).toFixed(3);
  const sections = list
    .map((s) => `<section class="frame"><div class="scene"><p>${esc(s.text)}</p></div></section>`)
    .join('\n');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(title || 'video')}</title>
<style>
  body { margin: 0; }
  section.frame { width: ${size.width}px; height: ${size.height}px; box-sizing: border-box; }
  .scene { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: #ffffff; }
  .scene p { font-size: 56px; font-weight: 700; color: #111827; text-align: center; padding: 48px; margin: 0; }
</style></head>
<body><div data-composition-id="root" data-duration="${totalSec}">${sections}</div></body></html>`;
  writeFileRetry(path.join(dir, 'index.html'), html, 'utf8');

  if (!hasHyperframes()) {
    throw new Error(
      'hyperframes CLI not found. Install it (`npm install -g hyperframes` or via npx), '
      + 'then rerun with --renderer hyperframes.',
    );
  }

  log(`[render] hyperframes -> ${outFile}`);
  const direct = runCli('hyperframes', [
    'render', dir, '--output', outFile, '--fps', String(fpsN), '--format', 'mp4', '--quiet',
  ]);
  const r = direct.error
    ? runCli('npx', ['hyperframes', 'render', dir, '--output', outFile, '--fps', String(fpsN), '--format', 'mp4', '--quiet'])
    : direct;
  if (r.error) throw new Error(`hyperframes render could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`hyperframes render failed (${r.status})\n${tailOf(r)}`);

  return describe({ outFile, scenes: list, size, workDir: dir });
}
