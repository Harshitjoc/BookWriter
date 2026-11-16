import { compileFigure, exampleSpec as figureExample } from '../figures.mjs';
import { compileDiagram, exampleSpec as diagramExample } from '../diagram.mjs';
import { SHORTS_ART_FRAMES } from '../../../shared/shorts-schema.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Example drawings are placeholders for a named kind. Their words are not
 *  the short's words, so they are removed; the shapes stay. The same rule
 *  films use, so a short never inherits a page's sentences as labels. */
function withoutLabels(svg) {
  return String(svg)
    .replace(/<text\b[^>]*>[\s\S]*?<\/text>/g, '')
    .replace(/<tspan\b[^>]*>[\s\S]*?<\/tspan>/g, '');
}

/** The scene's optional engine drawing, compiled the way films compile theirs. */
function artSvg(art, sceneId) {
  try {
    if (art.kind === 'figure') {
      const spec = art.spec && typeof art.spec === 'object' ? art.spec : figureExample(art.figure);
      if (!spec) throw new Error(`unknown figure "${art.figure}"`);
      const svg = compileFigure({ ...spec, kind: spec.kind || art.figure });
      return art.spec ? svg : withoutLabels(svg);
    }
    const spec = art.spec && typeof art.spec === 'object' ? art.spec : diagramExample(art.shape);
    if (!spec) throw new Error(`unknown diagram "${art.shape}"`);
    const svg = compileDiagram({ ...spec, kind: spec.kind || art.shape });
    return art.spec ? svg : withoutLabels(svg);
  } catch (e) {
    throw new Error(`scene ${sceneId} art could not be drawn: ${e.message}`, { cause: e });
  }
}

export function buildShortsHtml({ plan, size, motionHref = null, timings = null, credits = [] }) {
  const { width, height } = size;
  const scenes = plan.scenes || [];

  const frames = scenes.map((s, i) => {
    const kind = s.visual?.kind || 'kinetic-text';
    const text = s.text || s.visual?.text || '';
    const motion = s.motion || { type: 'zoom-in', intensity: 0.15 };
    const animClass = `motion-${motion.type}`;
    const emphasis = s.emphasis ? 'emphasis' : '';
    const caption = s.caption && s.caption !== text
      ? `<div class="caption"><span>${esc(s.caption)}</span></div>`
      : '';

    /* An engine drawing may ride beside the words on frames that can hold
       one; its animation is declared on the frame and timed like a film's. */
    const art = SHORTS_ART_FRAMES.includes(kind) && s.visual?.art ? s.visual.art : null;
    const drawing = art ? `<div class="scene-art art-visual">${artSvg(art, s.id)}</div>` : '';
    const frameAnim = art?.animate ? ` data-anim="${esc(art.animate)}" style="--scene-ms:${Number(timings?.[i] ?? s.dur) || 2000}ms"` : '';
    const sceneClass = art ? `${kind} has-art` : kind;
    /* A photo scene shows a real photograph of a physical subject, full bleed.
       The photos live beside the work dir, so the href climbs one level. */
    const creditsHtml = credits.length && i === scenes.length - 1
      ? `<div class="credits">${credits.map((c) => esc(c)).join('<br>')}</div>`
      : '';

    let content;
    if (kind === 'photo') {
      content = `<div class="scene photo ${animClass}"><img class="photo-img" src="../${esc(s.visual.src || '')}" alt=""></div>`;
    } else if (kind === 'hook') {
      content = `<div class="scene ${sceneClass} ${animClass} ${emphasis}"><div class="hook-bg"></div>${drawing}<div class="hook-kicker">watch this</div><h1 class="hook-text">${esc(text)}</h1></div>`;
    } else if (kind === 'payoff') {
      content = `<div class="scene ${sceneClass} ${animClass}"><div class="payoff-card"><div class="payoff-kicker">one idea, one page</div><h2 class="payoff-text">${esc(text)}</h2></div>${drawing}</div>`;
    } else if (kind === 'loop-frame') {
      content = `<div class="scene ${sceneClass} ${animClass}"><div class="loop-bg"></div>${drawing}<p class="loop-text">${esc(text)}</p></div>`;
    } else if (kind === 'callout') {
      content = `<div class="scene ${sceneClass} ${animClass}">${drawing}<div class="callout-bubble"><span class="callout-text">${esc(text)}</span></div></div>`;
    } else if (kind === 'reveal') {
      content = `<div class="scene ${sceneClass} ${animClass}"><div class="reveal-mask"></div>${drawing}<p class="reveal-text">${esc(text)}</p></div>`;
    } else if (kind === 'book-idea') {
      content = `<div class="scene ${sceneClass} ${animClass}">${drawing}<div class="book-card"><div class="book-mark">idea</div><p class="book-text">${esc(text)}</p></div></div>`;
    } else if (kind === 'split') {
      content = `<div class="scene ${sceneClass} ${animClass}"><div class="split-half split-a"><span>${esc(s.visual?.left || 'before')}</span></div><div class="split-half split-b"><span>${esc(s.visual?.right || 'after')}</span></div></div>`;
    } else {
      content = `<div class="scene ${sceneClass} ${animClass}"><p class="kinetic-text">${esc(text)}</p></div>`;
    }

    return `<section class="frame" data-scene="${s.id}" data-dur="${s.dur}" data-sfx="${s.sfx || ''}"${frameAnim}>${content}${caption}${creditsHtml}</section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width},height=${height}">
<title>${esc(plan.title)}</title>
<link rel="stylesheet" href="shorts-motion.css">
<style>
:root {
  --sw:${width}px;
  --sh:${height}px;
  --fps:${plan.fps || 30};
}
</style>
</head>
<body>
<main class="reel">
${frames}
</main>${motionHref ? `<script src="${esc(motionHref)}"></script>` : ''}</body>
</html>`;
}

export function buildShortsMotionCss({ fontsCssHref = '../src/engine/fonts/fonts.css' } = {}) {
  return `/* Shorts motion CSS - kinetic, scroll-stopping. */
@import url('${fontsCssHref}');
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #000; font-family: Inter, system-ui, sans-serif; }
.reel { display: block; }
.frame {
  position: relative;
  width: var(--sw);
  height: var(--sh);
  overflow: hidden;
  background: linear-gradient(135deg, #0a0a1a 0%, #1a1a3a 100%);
}

.scene {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 9% 9%;
}

.hook { background: radial-gradient(circle at 50% 38%, #6366f1 0%, #17173a 45%, #080812 100%); }
.hook-bg { position: absolute; inset: 0; background: radial-gradient(circle at center, transparent 26%, rgba(0,0,0,0.72) 100%); }
.hook-kicker {
  position: absolute;
  top: 11%;
  z-index: 2;
  color: #c7d2fe;
  font-size: clamp(14px, 2.2vw, 22px);
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}
.hook-text {
  position: relative;
  z-index: 2;
  color: #fff;
  font-family: "Space Grotesk", Inter, sans-serif;
  font-size: clamp(46px, 8.2vw, 92px);
  font-weight: 800;
  text-align: center;
  line-height: 1.04;
  text-shadow: 0 4px 40px rgba(99, 102, 241, 0.85);
  letter-spacing: -0.03em;
}

.loop-frame { background: radial-gradient(circle at 50% 44%, #312e81 0%, #11112a 48%, #080812 100%); }
.loop-bg { position: absolute; inset: 0; background: radial-gradient(circle at center, transparent 30%, rgba(0,0,0,0.7) 100%); }
.loop-text {
  position: relative;
  z-index: 2;
  color: #e0e7ff;
  font-family: "Space Grotesk", Inter, sans-serif;
  font-size: clamp(34px, 6vw, 66px);
  font-weight: 700;
  text-align: center;
  line-height: 1.08;
  text-shadow: 0 2px 30px rgba(99, 102, 241, 0.6);
}

.kinetic { background: linear-gradient(180deg, #090914 0%, #171735 100%); }
.kinetic-text {
  color: #fff;
  font-family: "Space Grotesk", Inter, sans-serif;
  font-size: clamp(38px, 6.6vw, 74px);
  font-weight: 700;
  text-align: center;
  line-height: 1.1;
  text-shadow: 0 2px 26px rgba(0,0,0,0.85);
}

.callout { background: linear-gradient(135deg, #0d9488 0%, #0a0a1a 72%); }
.callout-bubble {
  background: rgba(255,255,255,0.96);
  padding: 30px 54px;
  border-radius: 70px;
  box-shadow: 0 24px 80px rgba(13, 148, 136, 0.55);
}
.callout-text {
  color: #0a0a1a;
  font-size: clamp(30px, 5.4vw, 58px);
  font-weight: 700;
  font-family: "Space Grotesk", Inter, sans-serif;
}

.payoff { background: radial-gradient(circle at 50% 42%, #10b981 0%, #0d3b2e 38%, #080812 100%); }
.payoff-card {
  background: rgba(255,255,255,0.1);
  backdrop-filter: blur(10px);
  border: 2px solid rgba(16, 185, 129, 0.6);
  padding: 38px 54px;
  border-radius: 26px;
  box-shadow: 0 30px 90px rgba(16, 185, 129, 0.45);
  max-width: 88%;
}
.payoff-kicker {
  color: #a7f3d0;
  font-size: clamp(13px, 2vw, 20px);
  font-weight: 700;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  text-align: center;
  margin-bottom: 18px;
}
.payoff-text {
  color: #fff;
  font-family: "Space Grotesk", Inter, sans-serif;
  font-size: clamp(38px, 7vw, 74px);
  font-weight: 800;
  text-align: center;
  line-height: 1.05;
}

.book-idea { background: linear-gradient(160deg, #10102a 0%, #1e1b4b 100%); }
.book-card {
  width: 84%;
  background: #f8fafc;
  color: #0f172a;
  border-radius: 8px 22px 22px 8px;
  padding: 46px 50px 46px 70px;
  box-shadow: 18px 18px 0 #4338ca, 0 30px 70px rgba(0,0,0,0.45);
  position: relative;
}
.book-card::before {
  content: "";
  position: absolute;
  left: 22px;
  top: 0;
  bottom: 0;
  width: 10px;
  background: #4338ca;
}
.book-mark {
  color: #4338ca;
  font-size: clamp(13px, 2vw, 20px);
  font-weight: 800;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  margin-bottom: 16px;
}
.book-text {
  margin: 0;
  font-family: "Space Grotesk", Inter, sans-serif;
  font-size: clamp(30px, 5.2vw, 58px);
  font-weight: 700;
  line-height: 1.12;
}

.split { display: grid; grid-template-columns: 1fr 1fr; padding: 0; }
.split-half { display: flex; align-items: center; justify-content: center; padding: 8%; }
.split-a { background: #0a0a1a; color: #fca5a5; }
.split-b { background: #0d9488; color: #ecfeff; }
.split-half span { font-size: clamp(30px, 5vw, 54px); font-weight: 800; text-align: center; }

.reveal { background: #080812; }
.reveal-mask {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 0%, #080812 46%, #080812 100%);
}
.reveal-text {
  position: relative;
  z-index: 2;
  color: #fef3c7;
  font-size: clamp(38px, 6.4vw, 72px);
  font-weight: 800;
  text-align: center;
  line-height: 1.08;
}

.caption {
  position: absolute;
  left: 7%;
  right: 7%;
  bottom: 13%;
  z-index: 8;
  text-align: center;
}
.caption span {
  display: inline-block;
  background: rgba(0,0,0,0.62);
  color: #fff;
  padding: 12px 20px;
  border-radius: 10px;
  font-size: clamp(20px, 3.4vw, 36px);
  font-weight: 700;
  line-height: 1.2;
}

/* ---- an engine drawing beside the words --------------------------------- */
/* Only the frames that declare art carry .has-art; a text-only frame keeps
   the layout it always had. compileFigure/compileDiagram emit width="100%",
   so the box below decides the height and preserveAspectRatio keeps the
   drawing from stretching. */
.scene.has-art { flex-direction: column; gap: 2.5%; }
/* The drawing sits on a paper plate: the engine compiles its colours for the
   book's light page, and on the dark reel background they disappear. The
   plate is the book-card's cousin — same surface, same colour roles. */
.scene-art {
  position: relative;
  z-index: 2;
  flex: 0 1 auto;
  width: 72%;
  height: 34%;
  min-height: 0;
  background: #f8fafc;
  border-radius: 16px;
  padding: 3.5%;
  box-shadow: 0 18px 60px rgba(0,0,0,0.55);
}
.scene-art svg { display: block; width: 100%; height: 100%; }

/* ---- a photograph of a physical subject ---------------------------------- */
/* Full bleed. The photos live beside the work dir (renderShorts clears the
   work dir on every run), so the href climbs one level out of it. */
.scene.photo { padding: 0; }
.photo-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ---- on-screen credits ---------------------------------------------------- */
.credits {
  position: absolute;
  left: 7%;
  right: 7%;
  bottom: 3%;
  z-index: 9;
  padding: 10px 16px;
  border-radius: 8px;
  background: rgba(0,0,0,0.62);
  color: #fff;
  font-size: clamp(13px, 2vw, 20px);
  line-height: 1.5;
  text-align: center;
}

/* ---- scene animation ----------------------------------------------------- */
/* The same vocabulary film.css gives the film: film-motion.js assigns the
   classes and the delays, and this file supplies the keyframes. Every rule
   is scoped to section[data-anim], so a frame without an animation plan
   stays exactly the still it always was. Timings stretch to the scene via
   the --scene-ms each frame carries. */
section[data-anim] .f-draw {
  stroke-dasharray: var(--m-len, 1000);
  animation: f-draw var(--f-dur, .7s) ease-out both;
}
@keyframes f-draw {
  from { stroke-dashoffset: var(--m-len, 1000); }
  to { stroke-dashoffset: 0; }
}
section[data-anim] .f-step {
  animation: f-step var(--f-dur, .5s) ease-out both;
}
@keyframes f-step {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* Limb figures: the compiler tags .m-arm/.m-leg/.m-body; the film plays the
   same cycle the book does, in place. A run is the cycle, twice the tempo. */
section[data-anim="run"] { --f-limb: .7s; }
section[data-anim="walk"] svg .m-arm,
section[data-anim="run"] svg .m-arm {
  transform-box: fill-box; transform-origin: top center;
  animation: f-step-arm var(--f-limb, 1.6s) ease-in-out infinite;
}
section[data-anim="walk"] svg .m-leg,
section[data-anim="run"] svg .m-leg {
  transform-box: fill-box; transform-origin: top center;
  animation: f-step-leg var(--f-limb, 1.6s) ease-in-out infinite;
}
section[data-anim="walk"] svg .m-body,
section[data-anim="run"] svg .m-body {
  transform-box: fill-box;
  animation: f-bob 1s ease-in-out infinite;
}
section[data-anim="wave"] svg .m-arm {
  transform-box: fill-box; transform-origin: top center;
  animation: f-wave 1.6s ease-in-out infinite;
}
@keyframes f-step-arm {
  0%, 100% { transform: rotate(9deg); }
  50% { transform: rotate(-9deg); }
}
@keyframes f-step-leg {
  0%, 100% { transform: rotate(-9deg); }
  50% { transform: rotate(9deg); }
}
@keyframes f-wave {
  0%, 100% { transform: rotate(0deg); }
  50% { transform: rotate(-28deg); }
}
@keyframes f-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}

/* The tilt rotates the wrapper the svg sits in — one flat plane, which
   Chromium reliably composites in 3D — never the polygons inside it. */
section[data-anim="tilt"] { perspective: 900px; }
section[data-anim="tilt"] .art-visual {
  transform-style: preserve-3d;
  animation: f-tilt 7s ease-in-out infinite alternate;
}
@keyframes f-tilt {
  from { transform: rotateX(7deg) rotateY(-6deg); }
  to { transform: rotateX(-5deg) rotateY(7deg); }
}

/* CSS motion is kept for the preview. The finished mp4 gets its motion from
   ffmpeg zoompan, so a still screenshot is never animated twice. */
.motion-zoom-in { animation: zoomIn 2s ease-out forwards; }
.motion-zoom-out { animation: zoomOut 2s ease-out forwards; }
.motion-pan-right { animation: panRight 2s ease-out forwards; }
.motion-pan-left { animation: panLeft 2s ease-out forwards; }
.motion-fade-in { animation: fadeIn 1.5s ease-out forwards; }

@keyframes zoomIn { from { transform: scale(1); } to { transform: scale(1.15); } }
@keyframes zoomOut { from { transform: scale(1.15); } to { transform: scale(1); } }
@keyframes panRight { from { transform: translateX(-5%) scale(1.05); } to { transform: translateX(0) scale(1.05); } }
@keyframes panLeft { from { transform: translateX(5%) scale(1.05); } to { transform: translateX(0) scale(1.05); } }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

.emphasis .hook-text { animation: pulse 1s ease-in-out infinite; }
@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}
`;
}
