/* ==========================================================================
   shorts-schema.js - viral shorts schema (trend-aware, loopable, high-retention)
   --------------------------------------------------------------------------
   Separate from storyboard.js. Built for vertical social clips that ideate
   from book ideas and ride trends, not for faithfully filming pages.
   ========================================================================== */

import { FIGURE_KINDS } from '../engine/tools/figures.mjs';
import { KINDS as DIAGRAM_KINDS } from '../engine/tools/diagram.mjs';
import { ANIMATE_KINDS, ANIM_LIMB_FIGURES, ANIM_ISO_FIGURES, PHOTO_SRC } from './storyboard.js';

export const SHORTS_VERSION = 1;

export const SHORTS_ASPECTS = {
  '9:16': { width: 1080, height: 1920 },
  'vertical': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '4:3': { width: 1080, height: 810 },
};

export const SHORTS_ASPECT_IDS = Object.keys(SHORTS_ASPECTS);
export const DEFAULT_SHORTS_ASPECT = '9:16';
export const DEFAULT_SHORTS_FPS = 30;

export const SHORTS_VISUAL_KINDS = [
  'hook',
  'kinetic-text',
  'zoom-pan',
  'callout',
  'split',
  'reveal',
  'book-idea',
  'diagram-zoom',
  'text-overlay',
  'payoff',
  'loop-frame',
  'photo',
];

export const SHORTS_TRANSITIONS = ['cut', 'fade', 'zoom', 'swipe', 'none'];
export const SHORTS_SFX = ['pop', 'whoosh', 'click', 'impact', 'swoosh', 'tick', 'whoomp'];

/* A scene may carry an engine drawing beside its words (visual.art): the same
   compiled figures and diagrams films use. Only the frames that can hold a
   drawing take one; a kinetic-text or split frame stays text-only. */
export const SHORTS_ART_KINDS = ['figure', 'diagram'];
export const SHORTS_ART_FRAMES = ['hook', 'callout', 'reveal', 'book-idea', 'payoff'];

export const MAX_SHORTS_SEC = 60;
export const MIN_SHORTS_SEC = 5;
export const TARGET_SHORTS_MIN_SEC = 15;
export const TARGET_SHORTS_MAX_SEC = 25;
export const HOOK_MAX_SEC = 3;

const isStr = (v) => typeof v === 'string';
const filled = (v) => isStr(v) && v.trim().length > 0;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function normalizeShortsPlan(input, { fallbackTitle = 'Viral Short', aspect = DEFAULT_SHORTS_ASPECT } = {}) {
  if (!isObj(input)) throw new Error('a shorts plan must be an object');
  const scenes = (Array.isArray(input.scenes) ? input.scenes : []).map((raw, i) => {
    const s = isObj(raw) ? raw : {};
    return {
      id: filled(s.id) ? s.id.trim().toLowerCase() : `s${i + 1}`,
      t: Number.isFinite(Number(s.t)) ? Number(s.t) : i * 2000,
      dur: Number.isFinite(Number(s.dur)) ? Math.max(200, Number(s.dur)) : 2000,
      text: isStr(s.text) ? s.text.trim() : '',
      narration: isStr(s.narration) ? s.narration.trim() : (isStr(s.text) ? s.text.trim() : ''),
      caption: isStr(s.caption) ? s.caption.trim() : (isStr(s.text) ? s.text.trim() : ''),
      visual: isObj(s.visual) ? s.visual : { kind: 'kinetic-text', text: isStr(s.text) ? s.text : '' },
      transition: SHORTS_TRANSITIONS.includes(s.transition) ? s.transition : 'cut',
      sfx: SHORTS_SFX.includes(s.sfx) ? s.sfx : null,
      motion: isObj(s.motion) ? s.motion : { type: 'zoom-in', intensity: 0.15 },
      emphasis: !!s.emphasis,
    };
  });

  const trend = isObj(input.trend)
    ? input.trend
    : (isObj(input.formatDna) ? input.formatDna : null);

  return {
    version: SHORTS_VERSION,
    title: filled(input.title) ? input.title.trim() : fallbackTitle,
    hook: filled(input.hook) ? input.hook.trim() : (scenes[0]?.text || fallbackTitle),
    aspect: SHORTS_ASPECT_IDS.includes(input.aspect) ? input.aspect : aspect,
    fps: Number.isFinite(Number(input.fps)) && Number(input.fps) > 0 ? Number(input.fps) : DEFAULT_SHORTS_FPS,
    loopable: input.loopable !== false,
    format: filled(input.format) ? input.format.trim() : (isStr(trend?.format) ? trend.format : null),
    formatDna: isObj(input.formatDna) ? input.formatDna : trend,
    trend,
    reference: isObj(input.reference) ? input.reference : (isObj(trend?.reference) ? trend.reference : null),
    sourceBook: isStr(input.sourceBook) ? input.sourceBook : null,
    scenes,
  };
}

/** Report every reason a scene's optional engine drawing cannot be rendered. */
function validateShortsArt(art, at, errors) {
  if (!SHORTS_ART_KINDS.includes(art.kind)) {
    errors.push(`${at} art must be a figure or a diagram`);
    return;
  }
  if (art.kind === 'figure') {
    if (!FIGURE_KINDS.includes(art.figure)) {
      errors.push(`${at} art figure must be one of ${FIGURE_KINDS.join(', ')}`);
    }
  } else if (art.spec != null && !isObj(art.spec)) {
    errors.push(`${at} art diagram spec must be an object`);
  } else if (art.spec == null && !DIAGRAM_KINDS.includes(art.shape)) {
    errors.push(`${at} art diagram needs a shape (${DIAGRAM_KINDS.join(', ')}) or a spec`);
  }
  if (art.animate != null) {
    if (!ANIMATE_KINDS.includes(art.animate)) {
      errors.push(`${at} art animate must be one of ${ANIMATE_KINDS.join(', ')}`);
    } else if (['walk', 'run', 'wave'].includes(art.animate)) {
      if (art.kind !== 'figure' || !ANIM_LIMB_FIGURES.includes(art.figure)) {
        errors.push(`${at} art ${art.animate} needs a figure with limbs (one of ${ANIM_LIMB_FIGURES.join(', ')})`);
      }
    } else if (art.animate === 'tilt') {
      if (art.kind !== 'figure' || !ANIM_ISO_FIGURES.includes(art.figure)) {
        errors.push(`${at} art tilt needs an isometric figure (one of ${ANIM_ISO_FIGURES.join(', ')})`);
      }
    }
  }
}

export function validateShortsPlan(input) {
  const errors = [];
  const warnings = [];
  if (!isObj(input)) return { ok: false, errors: ['shorts plan is not an object'], warnings };
  if (!Array.isArray(input.scenes) || input.scenes.length === 0) {
    errors.push('no scenes');
    return { ok: false, errors, warnings };
  }
  if (!filled(input.hook)) warnings.push('no hook set; first scene text will be used');
  const total = input.scenes.reduce((sum, s) => sum + (Number(s.dur) || 0), 0) / 1000;
  if (total > MAX_SHORTS_SEC) errors.push(`too long (${total.toFixed(1)}s); max ${MAX_SHORTS_SEC}s`);
  if (total < MIN_SHORTS_SEC) warnings.push(`very short (${total.toFixed(1)}s)`);
  if (total > TARGET_SHORTS_MAX_SEC) warnings.push('over target length for max retention; consider cutting');
  input.scenes.forEach((s, i) => {
    const at = `scene ${i + 1}`;
    if (!isObj(s.visual)) {
      errors.push(`${at} has no visual`);
    } else if (!SHORTS_VISUAL_KINDS.includes(s.visual.kind)) {
      errors.push(`${at} unknown visual kind "${s.visual.kind}"`);
    } else if (isObj(s.visual.art)) {
      if (!SHORTS_ART_FRAMES.includes(s.visual.kind)) {
        errors.push(`${at} a ${s.visual.kind} frame cannot carry art; only ${SHORTS_ART_FRAMES.join(', ')} can`);
      } else {
        validateShortsArt(s.visual.art, at, errors);
      }
    } else if (s.visual.kind === 'photo') {
      if (!filled(s.visual.src) || !PHOTO_SRC.test(s.visual.src)) {
        errors.push(`${at} photo src must name a file inside photos/, like "photos/dish.jpg"`);
      }
    }
  });
  return { ok: errors.length === 0, errors, warnings };
}

export function estimateShortsDuration(plan) {
  const scenes = plan?.scenes || [];
  return scenes.reduce((sum, s) => sum + (Number(s.dur) || 2000), 0);
}
