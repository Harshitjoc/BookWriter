const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildShortsHtml({ plan, size }) {
  const { width, height } = size;
  const scenes = plan.scenes || [];

  const frames = scenes.map((s) => {
    const kind = s.visual?.kind || 'kinetic-text';
    const text = s.text || s.visual?.text || '';
    const motion = s.motion || { type: 'zoom-in', intensity: 0.15 };
    const animClass = `motion-${motion.type}`;
    const emphasis = s.emphasis ? 'emphasis' : '';
    const caption = s.caption && s.caption !== text
      ? `<div class="caption"><span>${esc(s.caption)}</span></div>`
      : '';

    let content = '';
    if (kind === 'hook') {
      content = `<div class="scene hook ${animClass} ${emphasis}"><div class="hook-bg"></div><div class="hook-kicker">watch this</div><h1 class="hook-text">${esc(text)}</h1></div>`;
    } else if (kind === 'payoff') {
      content = `<div class="scene payoff ${animClass}"><div class="payoff-card"><div class="payoff-kicker">one idea, one page</div><h2 class="payoff-text">${esc(text)}</h2></div></div>`;
    } else if (kind === 'loop-frame') {
      content = `<div class="scene loop-frame ${animClass}"><div class="loop-bg"></div><p class="loop-text">${esc(text)}</p></div>`;
    } else if (kind === 'callout') {
      content = `<div class="scene callout ${animClass}"><div class="callout-bubble"><span class="callout-text">${esc(text)}</span></div></div>`;
    } else if (kind === 'reveal') {
      content = `<div class="scene reveal ${animClass}"><div class="reveal-mask"></div><p class="reveal-text">${esc(text)}</p></div>`;
    } else if (kind === 'book-idea') {
      content = `<div class="scene book-idea ${animClass}"><div class="book-card"><div class="book-mark">idea</div><p class="book-text">${esc(text)}</p></div></div>`;
    } else if (kind === 'split') {
      content = `<div class="scene split ${animClass}"><div class="split-half split-a"><span>${esc(s.visual?.left || 'before')}</span></div><div class="split-half split-b"><span>${esc(s.visual?.right || 'after')}</span></div></div>`;
    } else {
      content = `<div class="scene kinetic ${animClass}"><p class="kinetic-text">${esc(text)}</p></div>`;
    }

    return `<section class="frame" data-scene="${s.id}" data-dur="${s.dur}" data-sfx="${s.sfx || ''}">${content}${caption}</section>`;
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
</main>
</body>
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
