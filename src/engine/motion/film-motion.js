/* ==========================================================================
   film-motion.js  -  scene animation for the film document
   --------------------------------------------------------------------------
   Loaded by make-video.mjs's film.html only when at least one scene declares
   visual.animate. It is the film's cousin of motion.js â€” the book runtime
   stays untouched â€” and it does two jobs:

     1. Lay out the animation. For "draw" and "build" frames it staggers every
        stroke or stage across the scene's measured length: each element gets
        the class film.css keys on and an animation-delay proportional to its
        DOM order, so a diagram draws itself left-to-right, top-to-bottom with
        no compiler changes. Stick limb cycles and the iso tilt are pure CSS
        (the figure compiler already tags .m-arm / .m-leg / .m-body).

     2. Seek. window.__filmSeek(frame, tMs) pauses every animation under that
        frame at exactly tMs via the Web Animations API â€” the same
        deterministic pause the book runtime gives check.mjs and shot.mjs.
        Two seeks to the same t must produce identical pixels; that is what
        lets the video pipeline step a scene through time one screenshot at
        a time.

   It never adds, removes or rewrites content, and it is deliberately small,
   dependency-free and side-effect-free outside the frame it is told about.
   ========================================================================== */
(function () {
  var STROKED = 'svg path, svg line, svg polyline, svg circle, svg rect, svg polygon, svg ellipse';
  var DRAW_MS = 700;   // one stroke draws for this long
  var STEP_MS = 500;   // one stage fades in for this long

  function hasStroke(el) {
    try {
      var s = getComputedStyle(el);
      return s.stroke && s.stroke !== 'none' && parseFloat(s.strokeWidth) > 0;
    } catch { return false; }
  }

  /* Lay out one frame's animation. idempotent: safe to call again. */
  function prepare(frame) {
    var anim = frame.getAttribute('data-anim');
    if (!anim || frame.getAttribute('data-anim-ready') === '1') return;
    var ms = parseFloat(frame.style.getPropertyValue('--scene-ms')) || 4000;
    var dur = anim === 'draw' ? DRAW_MS : STEP_MS;
    var span = Math.max(600, ms - dur);

    if (anim === 'draw' || anim === 'build') {
      /* "draw" staggers every stroked shape; shapes that only fill (the
         isometric polygons) fade instead, so nothing pops in all at once.
         "build" staggers the svg's direct children â€” stages in author order. */
      var els = anim === 'build'
        ? frame.querySelectorAll('svg > *')
        : frame.querySelectorAll(STROKED);
      els.forEach(function (el, i) {
        if (anim === 'draw' && hasStroke(el)) {
          el.classList.add('f-draw');
          try {
            var len = el.getTotalLength ? el.getTotalLength() : 1000;
            el.style.setProperty('--m-len', String(Math.ceil(len)));
          } catch { el.style.setProperty('--m-len', '1000'); }
        } else {
          /* fade only: a transform here would fight the svg's own
             transform positioning attributes */
          el.classList.add('f-step');
        }
        el.style.animationDelay = String(Math.round((i / Math.max(1, els.length)) * span));
      });
    }
    /* walk / run / wave / tilt need no layout: film.css plays the compiler's
       own limb classes, or tilts the wrapper the svg sits in. */
    frame.setAttribute('data-anim-ready', '1');
  }

  function prepareAll() {
    document.querySelectorAll('section[data-anim]').forEach(prepare);
  }

  /* Pause every animation under one frame at tMs (milliseconds). Deterministic:
     the same t produces the same pixels, which is what frame capture needs.
     The play state is frozen first, the way motion.js does it — pause() on a
     running animation is asynchronous and can hold a different wall-clock
     instant from one run to the next; a css-frozen animation seeks exactly. */
  window.__filmSeek = function (frame, tMs) {
    prepare(frame);
    frame.querySelectorAll('*').forEach(function (el) {
      el.style.animationPlayState = 'paused';
    });
    var anims = frame.getAnimations ? frame.getAnimations({ subtree: true }) : [];
    anims.forEach(function (a) {
      try { a.currentTime = tMs; a.pause(); } catch { /* older engine */ }
    });
  };

  window.__filmReady = true;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', prepareAll);
  } else {
    prepareAll();
  }
})();
