# Proofpress

**Write one page at a time. Get a real book.**

[![MIT License](https://img.shields.io/badge/license-MIT-4338ca.svg)](LICENSE)
[![Node.js 20.19+](https://img.shields.io/badge/Node.js-20.19%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Version 1.0.0](https://img.shields.io/badge/version-1.0.0-5146d8.svg)](package.json)

A page here is a rigid box, 176 by 250 millimetres, which is B5. The same CSS drives the
screen and the print, so what you are looking at is what comes out of the printer. Write
one concept per page; AI can help draft a page, but the engine works just as well with
pages you write by hand. One command wraps them in a cover, contents, part dividers and
an index, then exports the book as a PDF.

B5 is the default, not the only option. A book can be trimmed to `a5`, `a4`,
`six-by-nine` or `b5-landscape`, dressed in one of six themes, and have its pages follow
a named shape — `standard`, `procedure`, `recipe`, `exercise`, `reference`. Three fields in
`book.json`, no template to copy. All of it is defined in one file,
[`src/engine/defaults.json`](src/engine/defaults.json).

No account, no hosted service, nothing to sign up for. The canvas is the guarantee: what
you see is what comes out of the printer. The whole engine runs locally from a command
line, and there is an optional browser cockpit (`npm run ui`) if you would rather point and
click — see [`src/client/`](src/client/). Either way you are authoring against the same
canvas, because it is the engine, not the interface, that draws the pages. Turn book pages
into vertical Shorts with `npm run shorts -- books/<slug>`.

**New here? Read [the guide](docs/GUIDE.md).** It goes from an empty folder to a printable
book in one sitting.

**Already have a book and want to know what the engine does with it? Read
[How a book actually gets made](docs/HOW-IT-WORKS.md).** It walks the whole pipeline step by
step — the five files and which one is generated, why your interior is a *pool* of pages
rather than a sequence, how `book.json` picks the pages and in what order, where the page
numbers come from, and why the PDF matches the screen. It traces a real book from six files
to a six-page PDF, with the arithmetic that explains the page count.

Proofpress is for independent nonfiction authors, educators, consultants and technical
communicators who want a deliberate page for each idea and a book they can inspect before
export. It is an engine, not a hosted writing service: your files stay editable, AI is
optional, and the same local tools power both the command line and the cockpit.

**Stack:** Node.js powers the engine and CLI; React and Vite power the optional browser
cockpit; Electron packages the desktop app; Capacitor builds the Android shell; Playwright
Chromium measures and exports pages. See [`package.json`](package.json) for the exact
dependencies and scripts.

## On this page

- [What it makes](#what-it-makes)
- [Download the apps](#download-the-apps)
- [Start here](#start)
- [Make your own book](#your-own-book)
- [Use the browser cockpit](#or-point-and-click-instead)
- [Draft, import, film and export](#a-film-from-the-same-pages)
- [Change the engine safely](#changing-the-engine-safely)
- [How the build loop works](#the-loop-honestly)
- [Project structure](#what-is-where)
- [Common questions](#common-questions)
- [Contributing](#contributing)
- [License](#licence)

---

## What it makes

![Ten finished pages from the showcase book: resting meat, the bloom, companion planting, packing cubes, golden hour, progressive overload, spaced repetition, the fork, the emergency fund, circuit breaker.](books/showcase/showcase-pages.png)

Ten pages, ten subjects, one engine. Cooking, coffee, gardening, travel, photography,
fitness, language, chess, money, code. None of them is a mockup: that is the actual
output, it is all in [`books/showcase/`](books/showcase/), and the PDF is the same thing
again.

### One page, close up

![Two pages side by side. On the left, a photo page about resting meat. On the right, a diagram page about circuit breakers.](docs/images/page-photo-and-diagram.png)

Five of the ten carry a **photograph**, because the thing being taught is physical. Five
carry an **SVG diagram**, because the thing being taught is a mechanism. Both bands are
the same height, so the page below them is laid out identically either way.

Same page shape every time. Same colour meanings every time: indigo is the thing being
taught, teal is the good outcome, red is the mistake, amber is the thing worth
protecting. Learn them on page one and by page forty you are reading the picture before
you read the paragraph.

### And the parts you do not write

![The four generated pages: a cover, a contents with real page numbers, a part divider, and an alphabetical index.](docs/images/generated-pages.png)

The cover, the copyright page, the contents **with real page numbers**, a divider in
front of every part, and an alphabetical index. One page counter runs through all of it,
so the number printed on page 40 is genuinely page 40 of the PDF. The contents and the
index paginate themselves as the book grows, and they are recomputed on every build, so
a page number can never go stale.

---

## Download the apps

**Landing page: [harshitjoc.github.io/BookWriter](https://harshitjoc.github.io/BookWriter/)** — read the
books online and grab the installers from one place.

| Platform | Download |
|---|---|
| Windows | [latest release](https://github.com/Harshitjoc/BookWriter/releases/latest) (.exe installer) |
| macOS | [latest release](https://github.com/Harshitjoc/BookWriter/releases/latest) (.dmg) |
| Linux | [latest release](https://github.com/Harshitjoc/BookWriter/releases/latest) (.AppImage) |
| Android | [proofpress-android.apk](https://github.com/Harshitjoc/BookWriter/releases/latest/download/proofpress-android.apk) |

The desktop app is the full engine in a window; the phone app keeps its own book copies on-device
(read, edit, import/export — see [`docs/APPS.md`](docs/APPS.md)). Builds are unsigned, so your OS
may warn on first launch. First launch downloads Playwright Chromium (the browser that measures
pages); `ffmpeg` is needed for film/shorts. No account, no hosted sync: a book moves between
devices as one `.proofpress.zip` from the cockpit's **ship → import · export** panel.

---

## Start

You need [Node](https://nodejs.org) 20.19 or newer (22.12+ recommended). That is all.

```bash
git clone https://github.com/Harshitjoc/BookWriter.git
cd BookWriter
npm install
npx playwright install chromium      # the headless browser that measures and exports
```

Then build the showcase, to prove it works:

```bash
npm run build  -- books/showcase              # -> books/showcase/book.html
npm run check  -- books/showcase/book.html    # every page must read 0 mm
npm run shot   -- books/showcase/book.html    # one PNG per page. LOOK at them.
npm run export -- books/showcase/book.html    # -> books/showcase/book.pdf
```

## Your own book

```bash
cp -r books/starter books/my-book
mv books/my-book/starter.html books/my-book/my-book.html
```

Then, in that folder:

1. **`book.json`** — the title, your name, the site in the footer, and the running order.
2. **`VOICE.md`** — how your book sounds. Rewrite it. It is the file that decides whether
   your pages read like you or like a machine.
3. **`blocks.md`** — a line for each page you mean to write.

Now open the folder in Claude Code and say:

> make a block on **&lt;your topic&gt;**

The `/block` skill in `.claude/skills/block/` asks whether you have your own take on it
first, drafts the words in your voice and waits for your edits, then writes the page,
draws the diagram as SVG, and checks that it fits. Rebuild, and it is in the book.

No agent? Copy a `<section class="sheet bb">` out of the showcase and write it by hand.
Nothing here needs an AI. It is just faster with one.

[The guide](docs/GUIDE.md) walks through all of this properly, including `book.json` field by
field, the markup of a page, and what to do when something breaks.

## Or point and click instead

If you would rather not memorise the commands:

```bash
npm run ui          # http://127.0.0.1:5173
```

One window with the source files on the left and the **real built book** on the
right, a button each for build / check / shot / export, the check table, the shot gallery,
and the tool's own output as it runs. It can also scaffold a new book for you.

The other tabs cover the rest of the work:

- **Draft.** Ask a model for one page, in your book's voice, and watch it arrive. It
  chooses the provider, streams the page, and then checks it against the real contract
  before offering to insert it. It never writes into your book on its own: insertion is a
  click, and adding the page's title to a part stays a human edit in `book.json`.
- **Photo.** Generate the photograph for a page that wants one, via the same
  `gen-image.mjs` the command line uses.
- **Diagram.** Compile one of the engine's own shapes and insert it as inline SVG.
- **Storyboard.** Plan a video scene by scene: what is shown, what is spoken, and which
  page, figure or diagram is behind it.
- **Video.** Film the saved plan with the local voice and burned-in captions. It writes
  only to the book's gitignored `video/` folder.
- **Measure and ship.** Check, shots, the board, the dashboard, export and publish run
  the same tools as the command line.

It is not a different engine. Every button runs the same `npm run` script you would have
typed, the preview is the actual `book.html` served off disk, and nothing in
`src/engine/tools/` knows the UI exists. If you delete `src/client/`, you lose the window, not
the book. Details in [`src/client/`](src/client/).

## A film from the same pages

A book can also become a short film. Plan it once in `books/<slug>/storyboard.json` (the
cockpit's **storyboard** tab can draft and save one), then:

```bash
node src/engine/tools/make-video.mjs books/<slug>
```

The tool photographs the real pages, draws engine figures and diagrams, reads the
narration with the local Windows voice, burns in the captions, and writes
`books/<slug>/video/<slug>.mp4` plus `captions.srt`. It never edits a page. Use `--silent`
on macOS or Linux, or whenever you want the film paced by the words instead of a voice.
`ffmpeg` must be on `PATH`; `--width 640` is a quick preview.

## From source, one command

The big path is that a source — a topic, a YouTube link, a page, a PDF, a docx, a
text or markdown file, a saved `.html` page, or a `.csv` spreadsheet — becomes a real
book (or a research-paper PDF) without leaving the cockpit.

```bash
npm run ui   # click the "from source" tab, paste or upload, press create
```

The engine reads the whole source, asks your provider for a plan (title, parts, page
shapes), then drafts every page through the same contract check a hand-written page gets.
Paid providers still refuse unless you tick the paid box. Paper mode writes
`books/<slug>/paper/paper.html` and prints it to `paper.pdf` through the same
Playwright path used for `book.pdf`.

Unlike the draft tool, this one does write files: it scaffolds a new book, because that
is the point. It never overwrites an existing `books/<slug>`, and the planner event
stream lets you see what it intents before a word is written.

## Drafting a page

```bash
node src/engine/tools/llm.mjs --list        # what is available, and what it costs
node src/engine/tools/draft-block.mjs books/my-book --topic "How a CDN works"
```

Ten providers. `ollama` and `lmstudio` run on your machine, are free, and need no key:
start there. Gemini, OpenRouter, Groq, GitHub Models and Mistral have free tiers whose
quotas the provider can change. OpenAI, Anthropic and xAI bill every token, and the
tools refuse them unless you pass `--allow-paid` — nothing selects them for you.

Keys go in `.env`; see [`.env.example`](.env.example). Model IDs are overridable
(`OPENAI_MODEL=…`), which is what you want when a provider renames a model.

### Bring your own key

No file to edit if you prefer: the cockpit's **keys** tab takes each provider's key from
your browser, and it overrides `.env` for the next draft or image request only. Tick
"Remember these" and they are written to localStorage on your machine; leave it off and
they live only for that tab. They are never sent anywhere except this repo's own server
on this machine, and never written to disk, logged, or shown back in full. The CLI still
reads `.env` first — the cockpit wins only while it has a key.

The drafter is told never to invent a number, a version or a quote, and to write
`[FACT NEEDED: …]` instead when it needs one. Those markers come back as a list, not as
a silently wrong sentence. `--archetype` picks the page's shape: `standard`,
`procedure`, `recipe`, `exercise` or `reference`.

## Changing the engine safely

```bash
npm test
```

Runs the full suite: providers, formats and themes, the page contract and drafter,
storyboards and video, motion, figures, print craft, export, publish, templates, the HTTP
surface, a real-browser suite, and a regression gate that rebuilds every committed book
and compares `sha256(book.html)` against `src/engine/tools/baseline.json`. If a hash moves,
you changed the books that already exist. Review it, then
`node src/engine/tools/regress.mjs --update`.

---

## The loop, honestly

```
write a page  ->  build  ->  check  ->  LOOK  ->  export
```

What each step actually does:

- **`build`** reads your pages as a *pool* and `book.json` as the running order, then wraps
  the selected pages in a cover, a copyright page, a contents, a divider per part and an
  index. Page numbers are assigned last, in the same pass that writes the contents, so they
  cannot go stale. The result is `book.html` — **generated, overwritten every build, never
  edit it.** Reordering the book or shipping a subset is a JSON edit, not HTML surgery.
- **`check`** opens the built book in a real browser, waits for the fonts, and measures how
  far each page runs past its box. Every page has to read `0 mm`. It also catches broken
  images and a stylesheet that failed to load. Exits 1 when it fails.
- **`shot`** writes one PNG per page at 2x. This is the part people skip, and it is the one
  that catches what a measurement cannot: overlap, a clipped label, a photo cropped through
  its subject, a diagram that confidently says the wrong thing. Open the PNGs.
- **`export`** prints to PDF obeying `@page { size:B5; margin:0 }` with backgrounds on, so the
  file is a 1:1 capture of the screen. 176 × 250 mm, one sheet per page.
- **Only you can check the voice.** Whether this sounds like you, whether the diagram says
  what you meant, whether this is the page you wanted. No tool has an opinion about that, so
  read every page before you publish it.

If a page overflows, cut words. Never shrink the drawing to make room: that clips the
bottom of it and calls the problem solved.

[How a book actually gets made](docs/HOW-IT-WORKS.md) walks all five steps against a real book,
including why the page count is `1 + 1 + 1 + (one divider per part) + (your blocks) + 1`.

---

## Diagrams are code

Every diagram in this repo is inline SVG that an AI wrote, in the page, as text.

That is not a purity thing, it is four practical wins. You can change one word without
regenerating anything. It prints sharp at any size, because it is vector. It costs
nothing. And the labels are never spelled wrong, which is the thing that gives away a
book nobody checked.

The vocabulary is small on purpose: cards, arrows, numbered badges, a key line, a dashed
boundary. The shape changes with the idea. A fork, a timeline, a before and after, a
tunnel. Full catalogue in
[`diagram-system.md`](.claude/skills/block/references/diagram-system.md).

## Photos, when a picture teaches better

Some things are physical. A dish resting, a plant next to its companion, what neatly
packed actually looks like. You cannot draw those, and a diagram of them is worse than
nothing.

```bash
node src/engine/tools/gen-image.mjs --check
node src/engine/tools/gen-image.mjs "<prompt>" books/my-book/images/thing.jpg --aspect 16:9
```

The default provider is **agy**, the Antigravity CLI signed into your Google account. It
needs no API key and costs nothing per image, because it runs on a plan you already have.
Install the CLI, run `agy` once to sign in, then `--check`. If a driver model has been
retired, `--check` lists the current ones and you put one in `.env` as
`AGY_DRIVER_MODEL`.

No CLI? `--provider gemini` uses the Gemini image API with a `GEMINI_API_KEY` in `.env`.
Same prompts, metered.

Five of the ten showcase pages were made this way, and **every prompt is in
[`books/showcase/images/`](books/showcase/images/)** next to its photo, so you can see
exactly what produced each one. The rules that matter: no text in the image, say the
light and the angle and the background, and give every photo in one book the same style
sentence so it reads as a book instead of a mood board. Details in
[`photo-blocks.md`](.claude/skills/block/references/photo-blocks.md).

---

## One file, more than one book

`book.json` can carry editions:

```json
"editions": { "free": ["Resting meat", "The bloom", "Progressive overload"] }
```

```bash
npm run build -- books/showcase --edition free    # -> book-free.html
```

Same pages, a shorter book, no second copy to keep in sync. Write the page once and let
it be three things: the page you sell, the post you publish the day you write it, and the
page in the free edition you give away.

---

## What is where

```
index.html              the cockpit's entry point
vite.config.js          the Vite config the server merges in
package.json            scripts and dependencies
docs/
  GUIDE.md              start here
  HOW-IT-WORKS.md       the pipeline, step by step, traced through a real book
src/
  engine/
    AUTHORING.md        the one rule, and how the canvas works
    defaults.json       every size, theme and archetype, in one place
    sheet.css           the rigid page frame. read this one.
    sizes/              the trims: b5, b5-landscape, a5, a4, six-by-nine
    themes/             the looks: studio, cookbook, manual, reference
    fonts/              self-hosted, so builds are offline and identical every time
    tools/              build-book, check, shot, export, gen-image, llm, draft-block,
                        source-intake, plan-from-source, make-book, make-paper
  server/
    index.mjs           the HTTP + Vite-middleware server behind the cockpit
  client/               the cockpit: components, panels, styles
  shared/
    byok.js             the bring-your-own-key layer, shared by client and server
tests/                  every suite: node tests/run.mjs
books/
  showcase/             the ten pages above
  archetypes            the page-shape examples, in src/engine/defaults.json and templates/
  starter/              copy this to begin
.claude/skills/block/   how an AI writes a page here: voice, diagrams, design rules
```

## The rules that keep it working

- **Never hand-edit `book.html`.** It is generated. Your work goes in the interior file.
- **Never add an `@media print` rule that changes a size, a font, or an image.** That is
  the one thing that makes a PDF stop matching the screen.
- **Books live two folders deep**, `books/<slug>/`, because every page links
  `../../src/engine/…`.
- **One concept per page.** If it needs two pages, it is two concepts.

## Common questions

### Does Proofpress require AI?

No. The book engine, browser cockpit and export workflow can be used without an AI provider.
Drafting and image generation are optional; local models are supported, and the tools gate
paid providers rather than selecting them silently.

### Which book formats can it create?

The engine exports print-ready PDF, reflowable EPUB3, and a standalone web HTML edition.
You can also export one page as an HTML, PNG or Markdown card.

### Is B5 the only supported page size?

No. B5 is the default; A5, A4, six-by-nine-inch and B5 landscape are also available. See
[`src/engine/defaults.json`](src/engine/defaults.json) for the supported sizes, themes and
page shapes.

### Where should I start?

Follow [the guide](docs/GUIDE.md) to build a first book, or read
[how the pipeline works](docs/HOW-IT-WORKS.md) if you already have source pages.

## Contributing

Issues and pull requests are welcome. Before changing the engine, run
[`npm run lint`](package.json) and [`npm test`](package.json); the test suite includes
real-browser checks and a regression gate for every committed book. Read
[the authoring rules](CLAUDE.md) before changing page layout or print behavior.

## Licence

MIT for the engine. The fonts are SIL Open Font Licence and the showcase photographs are
public domain. **What you make with it is yours**: the licence covers this engine, not
your book, and you owe nothing on what you sell. See [LICENSE](LICENSE).

Built by Harshit Joshi for his own books, and opened up because the engine was never
the hard part. The hard part is reading every page.
