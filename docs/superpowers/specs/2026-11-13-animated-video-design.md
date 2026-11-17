# Animated videos & shorts — design

Date: 2026-11-13
Status: approved in chat (see "Decisions" for the three calls the owner made)

## Intent and why

The engine films a book today, but its scenes barely move: films capture one
screenshot per scene, shorts are kinetic text only, and images are AI-generated
only. The owner wants one click on a finished book to produce a professional,
animated film or short — infographic build-ups, walking stick figures, diagrams
that draw themselves, tilting isometric scenes, cartoon characters — with
free-license photos where a real-world subject helps, and planning that reads
the book instead of asking for a topic line.

Success looks like: open the cockpit on a built book, click once, get an mp4
whose figure and diagram scenes visibly animate, whose shorts carry real
drawings, and whose physical subjects use properly attributed free photos.

## Goals

1. **Animation inside film scenes.** `draw` (strokes draw on), `build` (a
   diagram reveals stage by stage), `walk`/`run`/`wave` (stick-figure limb
   cycles), `tilt` (isometric cards). Selective by default: only hook/figure/
   diagram scenes animate; `title` and `page` scenes stay static.
2. **Shorts get visuals.** Shorts scenes can carry a compiled figure or
   diagram, animated the same way, auto-chosen from the page's own content.
3. **Cartoon characters** as new compiled SVG figure kinds, style approved
   via a throwaway spike first.
4. **Free images.** Openverse/Wikimedia search (no API key, CC/public-domain,
   attribution recorded) as first choice for physical subjects; the existing
   Antigravity AI generation stays as fallback.
5. **Zero-touch planning.** Films can be planned straight from the book's
   board (parts, pages, diagrams) with no typed topic; one click plans then
   renders.

## Non-goals

- No changes to book pages, print sizing, book.css, or the motion packs'
  behaviour on paper. The book runtime (`motion.js`) is untouched.
- No invented facts anywhere: narration comes from the book, visuals are
  compiled shapes, photos carry no words.
- No new npm dependencies in the engine.
- No AI-generated fake diagrams: a diagram is always the compiler's output.

## Anti-goals (failure even if it works)

- A film that photographs animated book pages as static stills while calling
  itself animated — the animation must come from the scene itself.
- Photos used as decoration where the repo's rule says diagrams are inline SVG.
- An auto-planner that schedules visuals the renderer will refuse.

## Decisions the owner made

- Photos: **both** sources — Openverse/Wikimedia first, AI-gen fallback.
- Animation policy: **selective** — only hook/figure/diagram scenes animate.
- Cartoon: **spike first** — samples + one 10-second clip for approval before
  the full build.

## Constraints

- Engine tools stay dependency-free (fetch and spawn only).
- Windows first: Playwright + ffmpeg are the proven path; SAPI voice.
- Every phase lands with `node tests/run.mjs` green, eslint at 0 errors, and
  the determinism gate (`regress.mjs`) untouched.
- Determinism: the same seek time must produce identical pixels. The
  regression ethos of this repo extends to frames.

## Architecture

### The unlock

`src/engine/motion/motion.js` already drives WAAPI (`getAnimations()`) and can
pause a page at an exact time (`__proofpressSeek`). It is book-scoped — it tags
`.sheet` elements — and stays untouched. The film gets its own small runtime
with the same technique.

### Seek-capture in films (phase 1)

- **New: `src/engine/motion/film-motion.js`** — a tiny script loaded by
  `film.html` only when some scene declares `visual.animate`. Per frame it:
  1. staggers elements for `draw`/`build` (assigns each stroke/group an
     `animation-delay` proportional to its DOM order — compiler-agnostic),
  2. exposes `window.__filmSeek(frameEl, tMs)` which pauses every animation
     under that frame at `tMs` via `getAnimations({subtree:true})` — the same
     deterministic pause the book runtime uses.
- **`src/engine/tools/film.css`** gains the film animation vocabulary:
  `f-draw` (stroke-dashoffset with `--m-len` normalisation, copied from the
  proven `m-draw` keyframe), `f-step` (fade/rise per stage), `f-wave`/`f-step-`
  limb/`f-bob` for stick figures (the book pack's proven keyframes, renamed),
  `f-tilt` for iso cards.
- **`src/shared/storyboard.js`**: new optional `visual.animate` field,
  `['draw','build','walk','run','wave','tilt']`. Validation: only `figure` and
  `diagram` scenes may animate; `walk/run/wave` require a stick figure kind
  (`stickPose`, `stickPair`, `stickAction`); `tilt` requires an isometric
  figure kind; `title`/`page` reject it.
- **`make-video.mjs`**: for each animated scene, capture
  `steps = clamp(round(sceneMs/1000 × ANIM_SAMPLE_HZ), 8, 60)` screenshots of
  that frame, seeking each one; ANIM_SAMPLE_HZ = 12 (stop-motion cadence,
  cheap and reads as intentional). Encode the image sequence with
  `-framerate <sample rate>` and conform to the timeline fps via `-r`.
  Static scenes keep the existing single-frame zoompan path unchanged.
- Per-scene cost: an animated scene costs its steps in Playwright screenshots
  (~10-15 ms each after the first) plus one ffmpeg pass. A 10-scene film with
  four animated scenes adds tens of seconds, not minutes.

### Diagram & figure animation (phases 2-3)

- No compiler changes for `draw` or stick limb cycles: the compilers already
  emit plain strokes, and figures already tag `.m-arm`/`.m-leg`/`.m-body`.
  film-motion renames those classes per frame (`f-arm` etc.) — actually it
  reuses the same class names; film.css keys on them inside
  `section[data-anim]` only, so book CSS never sees them.
- `build` stages by DOM order — no compiler changes, deterministic, works on
  every existing diagram kind.

### Cartoon characters (phase 4, spike first)

- Spike: 2-3 `cartoon` kinds (rounded head, expression, speech bubble, gesture
  arms) as compiled SVG + one 10-second sample clip rendered through the real
  pipeline. Throwaway. The owner approves the style; only then do the kinds
  join `FIGURE_KINDS`, the studio, `gen-figure --list`, and the planner's
  vocabulary.

### Shorts visuals (phase 5)

- `src/shared/shorts.js` (schema): optional per-scene `visual`
  (`{kind:'figure'|'diagram', ...}`), validated like films'.
- `renderer.mjs`: hook/callout/reveal/book-idea/payoff frames can embed the
  compiled SVG beside the text; film.css-style animation keys apply inside
  shorts frames the same way.
- `ideate.mjs`: picks a diagram shape from the page's own words (process
  words → `pipeline`, shrinking → `funnel`, before/after → `beforeAfter`,
  confrontation → `attack`, steps in time → `timeline`). This is a
  presentation choice, not a fact, so it does not violate the no-invention
  rule; the aria-label the page already carries stays the content source.
- `compose.mjs`: animated shorts scenes use the same seek-capture image
  sequence; static ones keep the single-still + zoompan path.
- Built and settled (2026-11-16): the drawing rides as `visual.art`
  (`{kind:'figure'|'diagram', figure|shape, spec?, animate?}`) on
  hook/callout/reveal/book-idea/payoff frames, compiled by the same
  `compileFigure`/`compileDiagram` path films use. The art box is a paper
  plate — the engine compiles its colours for the book's light page, and on
  the dark reel background they disappear, so the drawing gets the
  book-card's white surface. Voice timing happens before the shorts html is
  written, so an animated scene's `--scene-ms` is its measured length, the
  same order films use.

### Free images (phase 6)

- **New: `src/engine/tools/lib/free-images.mjs`** — searches Openverse
  (`https://api.openverse.org/v1/images/`, anonymous, licence-filtered to
  commercial-modification-allowed) with a Wikimedia Commons fallback. Returns
  `{url, license, creator, sourcePage}`. Built and settled (2026-11-16): the
  licence matcher accepts both spellings — Openverse's bare names (`by`,
  `by-sa`, `cc0`, `pdm`) and Commons' spelled-out ones (`CC BY-SA 4.0`,
  `Public domain`) — and refuses NC, ND and unknown terms. `ensurePhotoFile`
  is the one entry both renderers call: cached file + sidecar → use; missing →
  free search → download + sidecar; nothing suitable → AI generation
  (`generateWithAi` runs gen-image with agy, then gemini) with an honest
  sidecar; a file without its sidecar is a hard refusal, never a guess.
- `gen-image.mjs` gains `--provider openverse`; downloads the file and writes
  a `.license.json` sidecar beside it (creator, licence, source URL). The AI
  providers remain the fallback when search returns nothing suitable.
- **Storyboard schema**: `visual.kind: 'photo'` with `visual.src` naming a
  file inside the book's `video/photos/` (or `shorts/photos/`) folder.
  Validation requires the file and its `.license.json` to exist at film time.
  Photos are for physical subjects only — the planner's system prompt enforces
  it, and validation warns if more than a third of scenes are photos.
  Built and settled (2026-11-16): films render photos full bleed
  (`object-fit:cover`), shorts likewise, and both carry the photo credits
  element on the final frame — films' `.film-credits`, shorts' `.credits` —
  per the owner's on-screen-credits decision. The planner prompt names the
  photo kind with its rules (physical subjects, no text/people/logos, at most
  one photo per three scenes).

### Zero-touch planning (phase 7)

- `plan-storyboard.mjs` gains an auto entry point: call 1 reads the book's
  board (parts, page titles, diagram labels, open facts) and picks the
  strongest topic + angle + scene count; call 2 is the existing storyboard
  planner, now allowed to schedule `animate` and (sparingly) `photo`.
- CLI: `make-video books/<slug> --auto`. Server: `POST /api/video` action
  `autoplan` returns the plan without saving; the existing save + render flow
  follows. VideoPanel gains "auto-plan from this book"; ShortsPanel gains a
  one-click "render the best idea" (`--pick 1` is already the default).
- Built and settled (2026-11-17): step 1 lives in
  `src/engine/tools/lib/board.mjs` and is shared by the CLI and the server.
  `readBoard()` mirrors `/api/board` (built from the interior source, so it is
  live while a book is still being written) and adds one short excerpt per
  page; `autoBrief()` scores parts by drawings first, then length, then name —
  no model call, same book always same brief, and open facts are named as
  open ("point at that page, never state the missing number"). `--auto` plans
  only when `storyboard.json` is absent: a plan that already exists is filmed
  as it stands, so the flag can never overwrite a person's decision. The
  server's `POST /api/video` autoplan answers once with JSON (brief, plan,
  checks, page count) and writes nothing; the cockpit keeps saving as the
  explicit PUT. Shorts already defaulted to the top idea; the panel now makes
  that explicit with a "best idea" button that renders pick 1 without
  touching the dropdown.

## What the builder may decide

- Exact class names and keyframe timings inside film.css/film-motion.js.
- Openverse query tuning (size, aspect, source list) and its retry/backoff.
- The ideate keyword mapping for diagram shapes (it may be a table, not an LLM
  call — cheaper and deterministic).
- Cache shape for downloaded photos (suggested: `video/photos/<hash>.jpg` so
  repeated renders do not re-fetch).
- The cartoon spike's character vocabulary.

## Settled during the builder check

- **Animation timeline vs measured length.** The voice is timed *before* the
  film is built, so each scene's measured length is known when its animation
  is laid out. The film document carries a per-frame `--scene-ms`; draw/build
  staggers stretch across it. A scene animates for its whole measured length,
  and the finished pose holds for the last beat.
- **Shorts visuals.** A short recompiles the chosen shape unlabelled — the
  same `withoutLabels` path films use. The page's own words decide *which*
  shape, never what it says.
- **Tilt.** The 3D perspective lives on the HTML wrapper the svg sits in (one
  flat plane, which Chromium composites reliably), never on svg children. The
  compiled polygons are untouched.
- **Auto-plan step 1.** A deterministic heuristic over the board data picks
  the topic/angle; the existing LLM storyboard call stays step 2. No new cost.
- **Walk/run.** In place — the compiled figure steps where it stands.

Open, for the owner (phase 6 only): whether the AI photo fallback fires
automatically inside a render click when Openverse finds nothing, and where
attribution lives (sidecar file vs on-screen credits).

## Owner's answers (phase 6 + spike, settled)

- **Cartoon style: approved as shown** (spike 2026-11-16). `cartoonSay`,
  `cartoonAsk`, `cartoonShow` join `figures.mjs` and the planner's vocabulary.
  Bubble marks are drawn as stroke paths, not `<text>`, so the punctuation
  survives `withoutLabels` and nothing can invent a word.
- **Photo fallback: automatic.** When the free-image search returns nothing
  suitable, the AI generation fires inside the same render click. One click,
  possibly minutes; the log says which path was taken.
- **Attribution: on-screen credits.** Photo scenes' licence lines accumulate
  into a credits element on the film's final frame, so a published video
  carries its attributions. The `.license.json` sidecar stays as the record.

## What the builder must not decide

- The planner may never name a visual outside the renderer's catalog, and
  never writes narration that states a fact the book does not.
- No print-path CSS is touched; animation CSS lives only in film.css,
  film-motion.js, and the shorts renderer's own stylesheet.
- Reduced-motion: the film is a video — `prefers-reduced-motion` does not
  apply to rendered pixels, and that is fine; the *book* still freezes on
  paper exactly as before.

## Verification plan

- Unit: storyboard `animate` validation (legal/illegal combos); ideate's
  shape picking; free-images response shaping with a stubbed fetch; film-motion
  delay assignment (via a DOM fixture in the browser tests).
- Integration: `video.test.mjs` gains an animated-scene end-to-end render with
  real ffmpeg asserting (a) the mp4 exists and plays, (b) frame count matches
  the scene's step budget, (c) two seeks to the same t produce identical PNG
  bytes.
- Shorts: an animated-visual short renders end to end.
- Whole suite (`node tests/run.mjs`) green; `regress.mjs` unchanged because
  books do not change.
