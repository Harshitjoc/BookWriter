/* ==========================================================================
   lib/board.mjs  -  read a book's board, and pick the film worth making
   --------------------------------------------------------------------------
   Zero-touch planning needs two things before the model is asked anything:
   the book's own material, and a reason to film one part of it rather than
   another. readBoard() is the first: pages, titles, parts, drawings, open
   facts, and a short excerpt of each page's own words. autoBrief() is the
   second, and it is deliberately deterministic — a few comparisons over the
   board, no model call, no cost, the same book always yielding the same brief.

   The rule the brief obeys is the book's own rule: a drawing is the engine's
   strongest material, so the part with the most drawings leads. Departures
   from that are named in the warnings, never smoothed over.

   autoPlanBook() joins the two halves: read the board, brief it, then hand
   the brief to the one existing storyboard planner.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { readBookHtml, splitSheets } from './book-html.mjs';
import { FACT_RE, findFacts, interiorOf } from './facts.mjs';
import { planStoryboard, clampScenes } from '../plan-storyboard.mjs';

const EXCERPT = 240;

/** A page's own words, with drawings and markup removed and facts kept open. */
function pageText(html) {
  return String(html)
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(new RegExp(FACT_RE.source, 'g'), '[open fact]')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

/**
 * The cockpit's /api/board, minus the HTTP shape: one row per sheet with its
 * part, title, drawing, photo and open facts. Read from the interior SOURCE,
 * so it is live while a book is still being written.
 */
export function readBoard(bookDir) {
  const dir = path.resolve(bookDir);
  let config = {};
  const jp = path.join(dir, 'book.json');
  if (fs.existsSync(jp)) {
    try { config = JSON.parse(fs.readFileSync(jp, 'utf8')); } catch { /* defaults */ }
  }

  const html = readBookHtml(interiorOf(dir));
  const partOf = new Map();
  for (const part of config.parts || []) {
    for (const t of part.blocks || []) partOf.set(t, part.name);
  }

  const pages = splitSheets(html).map((s, i) => {
    const facts = findFacts(s.html);
    return {
      n: i + 1,
      title: s.title || '',
      kind: s.cls || '',
      part: partOf.get(s.title) || null,
      listed: partOf.has(s.title),
      diagram: /<svg[\s>]/i.test(s.html),
      photo: /<img[\s>]/i.test(s.html),
      facts: facts.length,
      factTexts: facts.map((f) => f.text),
      excerpt: pageText(s.html).slice(0, EXCERPT),
    };
  });

  const parts = (config.parts || []).map((part) => ({
    name: part.name,
    blocks: (part.blocks || []).length,
    pages: pages.filter((p) => p.part === part.name).length,
  }));

  return {
    title: config.title || path.basename(dir),
    parts,
    pages,
    totals: {
      pages: pages.length,
      listed: pages.filter((x) => x.listed).length,
      diagrams: pages.filter((x) => x.diagram).length,
      photos: pages.filter((x) => x.photo).length,
      facts: pages.reduce((a, x) => a + x.facts, 0),
    },
  };
}

/**
 * The deterministic first call: which part of this book is worth a film, what
 * the video should be called, how many scenes to ask for, and what the planner
 * must not say. No model, no network, no cost.
 */
export function autoBrief(board = {}) {
  const pages = (board.pages || []).filter((p) => p && p.title);
  if (!pages.length) {
    throw new Error(`"${board.title || 'the book'}" has no pages to plan from`);
  }
  const title = board.title || 'Untitled video';

  /* Group listed pages by part. A drawing is the engine's strongest material,
     so the part with the most drawings leads; then the longer part; then the
     alphabetically first, so the choice never depends on file order alone. */
  const groups = new Map();
  for (const p of pages) {
    if (!p.part) continue;
    const g = groups.get(p.part) || { name: p.part, pages: [], diagrams: 0 };
    g.pages.push(p);
    if (p.diagram) g.diagrams += 1;
    groups.set(p.part, g);
  }
  const part = [...groups.values()].sort((a, b) =>
    b.diagrams - a.diagrams ||
    b.pages.length - a.pages.length ||
    a.name.localeCompare(b.name))[0] || null;

  const pool = part ? part.pages : pages;
  const drawn = pool.filter((p) => p.diagram);
  const focus = (drawn.length ? drawn : pool).slice(0, 6);

  const topic = part ? part.name : title;
  const scenes = clampScenes(Math.min(10, Math.max(6, 3 + Math.ceil(pool.length / 2))));

  const focusList = focus.map((p) => `page ${p.n} "${p.title}"`).join(', ');
  const openList = pool.filter((p) => p.facts)
    .map((p) => `page ${p.n} "${p.title}" (waiting on: ${p.factTexts.filter(Boolean).join('; ') || 'an unnamed fact'})`);

  const extraBrief = [
    'THE BOOK\'S OWN MATERIAL',
    `"${title}" is a ${pages.length}-page book.` +
      (part ? ` Its strongest part is "${part.name}" (${part.pages.length} page(s), ${part.diagrams} with a drawing).` : ''),
    focusList ? `For "page" visuals, prefer: ${focusList}.` : '',
    'The drawings belong to the engine: name the page, never describe a new drawing.',
    openList.length
      ? `NEVER state an open fact. ${openList.join('; ')} — point at that page instead of saying the missing number.`
      : '',
    'Stay inside what the book says.',
  ].filter(Boolean).join('\n');

  const sourcePages = pool.slice(0, 8).map((p) => {
    const tags = [p.diagram ? 'drawing' : '', p.photo ? 'photo' : '', p.facts ? 'open fact' : '']
      .filter(Boolean).join(', ');
    return `page ${p.n} "${p.title}"${tags ? ` [${tags}]` : ''}: ${p.excerpt || ''}`;
  });
  const source = [`THE BOOK BOARD: "${title}", ${pages.length} pages.`, ...sourcePages].join('\n');

  return {
    title,
    topic,
    scenes,
    focusPages: focus.map((p) => ({ n: p.n, title: p.title })),
    source,
    extraBrief,
  };
}

/**
 * The whole zero-touch path for a book: board → brief → the existing planner.
 * Nothing is written here; the caller decides whether the plan is saved.
 */
export async function autoPlanBook({
  bookDir, scenes, provider, model, allowPaid = false, lang = null,
  dir = null, signal, fetchImpl, env = process.env, aspect = undefined,
} = {}) {
  const board = readBoard(bookDir);
  const brief = autoBrief(board);
  const out = await planStoryboard({
    topic: brief.topic,
    source: brief.source,
    title: brief.title,
    scenes: scenes == null ? brief.scenes : scenes,
    aspect,
    pages: board.totals.pages,
    provider,
    model,
    allowPaid,
    lang,
    dir,
    extraBrief: brief.extraBrief,
    signal,
    fetchImpl,
    env,
  });
  return { board, brief, ...out };
}
