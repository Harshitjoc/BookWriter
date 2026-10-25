import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const USER_SFX_DIR = path.join(ROOT, 'assets', 'sfx');

export const SFX_CATALOG = {
  pop: { file: 'pop.wav', kind: 'pop' },
  click: { file: 'click.wav', kind: 'click' },
  whoosh: { file: 'whoosh.wav', kind: 'whoosh' },
  swoosh: { file: 'swoosh.wav', kind: 'swoosh' },
  impact: { file: 'impact.wav', kind: 'impact' },
  whoomp: { file: 'whoomp.wav', kind: 'whoomp' },
  tick: { file: 'tick.wav', kind: 'tick' },
};

function run(args) {
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8', stdio: 'pipe' });
  if (r.error) throw new Error(`ffmpeg could not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr || '').trim().split('\n').slice(-3).join(' ')}`);
}

function generate(name, outFile) {
  const fadeIn = 'afade=t=in:st=0:d=0.005';
  if (name === 'whoosh' || name === 'swoosh') {
    const low = name === 'whoosh' ? 4200 : 2600;
    run(['-y', '-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=0.34:amplitude=0.6',
      '-af', `highpass=f=260,lowpass=f=${low},${fadeIn},afade=t=out:st=0.12:d=0.22,volume=0.7`,
      '-ar', '48000', '-ac', '1', outFile]);
    return;
  }
  if (name === 'impact') {
    run(['-y',
      '-f', 'lavfi', '-i', 'sine=frequency=72:duration=0.26',
      '-f', 'lavfi', '-i', 'anoisesrc=color=brown:duration=0.26:amplitude=0.5',
      '-filter_complex', `[0:a]volume=0.9[a];[1:a]lowpass=f=520,volume=0.45[b];[a][b]amix=inputs=2:duration=first:normalize=0,${fadeIn},afade=t=out:st=0.08:d=0.18`,
      '-ar', '48000', '-ac', '1', outFile]);
    return;
  }
  if (name === 'whoomp') {
    run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=108:duration=0.26',
      '-af', `${fadeIn},afade=t=out:st=0.06:d=0.2,lowpass=f=260,volume=0.9`,
      '-ar', '48000', '-ac', '1', outFile]);
    return;
  }
  if (name === 'click') {
    run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=1850:duration=0.055',
      '-af', `${fadeIn},afade=t=out:st=0.012:d=0.043,volume=0.5`,
      '-ar', '48000', '-ac', '1', outFile]);
    return;
  }
  if (name === 'tick') {
    run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=2300:duration=0.035',
      '-af', `${fadeIn},afade=t=out:st=0.008:d=0.027,volume=0.4`,
      '-ar', '48000', '-ac', '1', outFile]);
    return;
  }
  run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=0.11',
    '-af', `${fadeIn},afade=t=out:st=0.025:d=0.085,volume=0.6`,
    '-ar', '48000', '-ac', '1', outFile]);
}

/** Build the seven procedural sounds in the work folder. A user can drop a
 *  real recording into assets/sfx/<name>.wav and it wins over the generated one. */
export function ensureSfxBank(dir) {
  const target = dir || path.join(ROOT, '.scratch', 'shorts', 'sfx');
  fs.mkdirSync(target, { recursive: true });
  for (const [name, cfg] of Object.entries(SFX_CATALOG)) {
    const p = path.join(target, cfg.file);
    if (fs.existsSync(p) && fs.statSync(p).size > 44) continue;
    try { generate(name, p); } catch { /* composition keeps going without this cue */ }
  }
  return target;
}

export function getSfxPath(name, dir) {
  const cfg = SFX_CATALOG[name];
  if (!cfg) return null;
  const user = path.join(USER_SFX_DIR, cfg.file);
  if (fs.existsSync(user) && fs.statSync(user).size > 44) return user;
  const p = path.join(ensureSfxBank(dir), cfg.file);
  return fs.existsSync(p) && fs.statSync(p).size > 44 ? p : null;
}

export function pickSfxForScene(scene) {
  if (scene.sfx && SFX_CATALOG[scene.sfx]) return scene.sfx;
  if (scene.emphasis || scene.visual?.kind === 'hook') return 'pop';
  if (scene.transition === 'zoom' || scene.visual?.kind === 'reveal') return 'whoosh';
  if (scene.visual?.kind === 'callout') return 'click';
  return null;
}
