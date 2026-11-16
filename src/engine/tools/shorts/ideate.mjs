import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { YOUTUBE_FORMATS, pickYoutubeFormatForBook } from './youtube-trends.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');

function decodeEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\uFFFD\?/g, ', ')
    .replace(/\uFFFD/g, '');
}

function cleanHtml(value) {
  return decodeEntities(
    String(value || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

function splitSentences(value) {
  return String(value || '')
    .split(/(?<=[.!?])\s+/)
    .map((text) => text.trim())
    .filter(Boolean);
}

function parsePage(block) {
  const title = cleanHtml(block.match(/<h1[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h1>/)?.[1] || '');
  const sub = cleanHtml(block.match(/<div class="sub">([\s\S]*?)<\/div>/)?.[1] || '');
  const diagram = cleanHtml(block.match(/aria-label="([^"]*)"/)?.[1] || '');
  const explain = block.match(/<div class="explain">([\s\S]*?)<\/div>/)?.[1] || '';
  const paragraphs = [...explain.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)]
    .map((match) => ({
      text: cleanHtml(match[2]),
      close: /class="[^"]*\bclose\b/.test(match[1]),
    }))
    .filter((paragraph) => paragraph.text);
  const close = paragraphs.find((paragraph) => paragraph.close)?.text || '';
  const body = paragraphs.filter((paragraph) => !paragraph.close).map((paragraph) => paragraph.text);
  const sentences = body.flatMap(splitSentences);
  return {
    title,
    sub,
    diagram,
    close,
    sentences,
    firstSentence: sentences[0] || close || sub || title,
    secondSentence: sentences[1] || diagram || close || sentences[0] || title,
    thirdSentence: sentences[2] || close || diagram || sentences[1] || title,
  };
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function readJson(file) {
  const raw = readText(file);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readBookContext(slug) {
  const dir = path.join(ROOT, 'books', slug);
  const book = readJson(path.join(dir, 'book.json'));
  const voice = readText(path.join(dir, 'VOICE.md'));
  const interior = readText(path.join(dir, `${slug}.html`));
  const context = {
    slug,
    title: book?.title || slug,
    parts: book?.parts || [],
    brand: book?.brand,
    voice: voice ? voice.slice(0, 500) : null,
    pages: interior
      ? [...interior.matchAll(/<section class="sheet bb">([\s\S]*?)<\/section>/g)]
        .map((match) => parsePage(match[1]))
        .filter((page) => page.title)
      : [],
  };
  return context;
}

function short(value, max = 64) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 3).trim()}...` : text;
}

function sentenceCase(value) {
  const text = String(value || '').trim();
  return text ? `${text[0].toUpperCase()}${text.slice(1)}` : text;
}

function pickLine(...lines) {
  return lines.map((line) => String(line || '').trim()).find(Boolean) || '';
}

function timingFor(format) {
  const timing = format?.timing || {};
  return {
    hook: Number(timing.hookMs) || 1800,
    context: Number(timing.contextMs) || 2800,
    turn: Number(timing.turnMs) || 2800,
    idea: Number(timing.ideaMs) || 3200,
    payoff: Number(timing.payoffMs) || 3600,
    loop: Number(timing.loopMs) || 2400,
  };
}

function hookTextFor(format, page, context) {
  const title = page.title || context.title;
  if (format.format === 'rapid-list') return `3 things about ${short(title, 40)}`;
  if (format.format === 'micro-tip') return 'Do this next time.';
  if (format.format === 'book-idea') return sentenceCase(title);
  return sentenceCase(page.sub || title);
}

function hookNarrationFor(format, page) {
  const first = page.firstSentence;
  if (format.format === 'rapid-list') return `3 things about ${page.title}. ${first}`;
  if (format.format === 'cinematic-lesson') return `${page.title}. ${first}`;
  return first;
}

function loopFor(format, page, context) {
  if (/fair/i.test(context.title)) return 'So why do we still expect life to be fair?';
  if (format.loop) return format.loop;
  return `So why does ${short(page.title.toLowerCase(), 32)} still surprise us?`;
}

function sfxFor(format, index) {
  const plan = Array.isArray(format?.sfxPlan) ? format.sfxPlan : [];
  return plan[index] || null;
}

/* Which engine shape the short shows is a presentation choice, decided by the
   page's own words — never a fact, so it cannot invent one. The table is
   ordered: a page about steps in time gets a timeline before it gets a
   pipeline, and a shrinking story gets a funnel before a process reading.
   No match means no drawing; the short keeps its words only. */
const SHAPE_TABLE = [
  ['timeline', /\b(steps?|stages?|phases?|first|then|next|finally|later|eventually|over time|years?|days?|weeks?|months?|generations?)\b/i],
  ['funnel', /\b(shrinks?|shrinking|shrank|narrow(s|ed|ing)?|fewer|less and less|drop(s|ped|ping)?|decline|dwindl\w*|converge|filter\w*)\b/i],
  ['beforeAfter', /\b(before|after|used to|no longer|was|now|changed|turn(ed)? into)\b/i],
  ['attack', /\b(attack\w*|fight\w*|battle|against|defend\w*|threat\w*|enem\w*|versus|\bvs\.?\b|risk\w*|danger\w*)\b/i],
  ['pipeline', /\b(process\w*|pipeline|flows?|chain|sequence|assembly|line|system|machine)\b/i],
];

export function pickDiagramShape(text) {
  const words = String(text || '');
  for (const [shape, re] of SHAPE_TABLE) {
    if (re.test(words)) return shape;
  }
  return null;
}

function buildScenes({ context, page, format }) {
  const timing = timingFor(format);
  const title = page.title || context.title;
  const hookText = hookTextFor(format, page, context);
  const hookNarration = hookNarrationFor(format, page);
  const contextText = title;
  const contextNarration = pickLine(page.secondSentence, page.diagram, page.firstSentence, title);
  const turnText = pickLine(page.diagram, page.thirdSentence, page.secondSentence, page.firstSentence);
  const turnNarration = turnText;
  /* The turn shows the page's own drawing, building itself while its words
     are spoken. The shape comes from the page's words; the drawing is the
     engine's example for that shape, recompiled unlabelled. */
  const turnShape = pickDiagramShape([page.diagram, page.title].join(' '));
  const ideaText = pickLine(page.close, page.thirdSentence, page.secondSentence, page.sub, title);
  const ideaNarration = ideaText;
  const loopText = loopFor(format, page, context);
  const beats = [
    {
      id: 'hook',
      dur: timing.hook,
      text: hookText,
      narration: hookNarration,
      caption: short(hookText, 34),
      visual: { kind: 'hook', text: hookText },
      transition: 'cut',
      sfx: sfxFor(format, 0),
      motion: { type: 'zoom-in', intensity: 0.2 },
      emphasis: true,
    },
    {
      id: 'context',
      dur: timing.context,
      text: contextText,
      narration: contextNarration,
      caption: 'the page',
      visual: { kind: 'kinetic-text', text: contextText },
      transition: 'cut',
      sfx: sfxFor(format, 1),
      motion: { type: 'pan-right', intensity: 0.12 },
    },
    {
      id: 'turn',
      dur: timing.turn,
      text: turnText,
      narration: turnNarration,
      caption: 'the turn',
      visual: {
        kind: 'reveal',
        text: turnText,
        ...(turnShape ? { art: { kind: 'diagram', shape: turnShape, animate: 'build' } } : {}),
      },
      transition: 'cut',
      sfx: sfxFor(format, 2),
      motion: { type: 'zoom-out', intensity: 0.14 },
    },
    {
      id: 'idea',
      dur: timing.idea,
      text: ideaText,
      narration: ideaNarration,
      caption: 'the idea',
      visual: { kind: 'book-idea', text: ideaText },
      transition: 'cut',
      sfx: sfxFor(format, 3),
      motion: { type: 'zoom-in', intensity: 0.1 },
    },
    {
      id: 'payoff',
      dur: timing.payoff,
      text: context.title,
      narration: `One idea. One page. ${context.title}.`,
      caption: 'one page',
      visual: { kind: 'payoff', text: context.title },
      transition: 'fade',
      sfx: sfxFor(format, 4),
      motion: { type: 'zoom-out', intensity: 0.1 },
    },
    {
      id: 'loop',
      dur: timing.loop,
      text: loopText,
      narration: loopText,
      caption: 'why?',
      visual: { kind: 'loop-frame', text: loopText },
      transition: 'fade',
      sfx: null,
      motion: { type: 'fade-in', intensity: 0.05 },
    },
  ];

  let at = 0;
  return beats.map((beat) => {
    const scene = { ...beat, t: at };
    at += beat.dur;
    return scene;
  });
}

function formatForIndex(selected, index) {
  if (index === 0) return selected;
  const pool = YOUTUBE_FORMATS.filter((format) => format.id !== selected?.id);
  const fallback = pool[(index - 1) % pool.length];
  return fallback ? { ...fallback, source: selected?.source || 'youtube-format-catalog' } : selected;
}

export async function ideateShorts({
  slug, trend: forcedTrend, angle, maxIdeas = 4, offline = false, refresh = false,
} = {}) {
  const context = readBookContext(slug);
  const trend = await pickYoutubeFormatForBook(slug, context, { offline, trend: forcedTrend, refresh });
  const pages = context.pages.length ? context.pages : [{ title: context.title, sub: '', firstSentence: context.title, secondSentence: context.title, thirdSentence: context.title, close: context.title, diagram: '', sentences: [] }];
  const chosen = angle
    ? [pages.find((page) => page.title.toLowerCase() === angle.toLowerCase()) || { ...pages[0], title: angle }]
    : pages;
  const count = Math.min(Math.max(1, maxIdeas), chosen.length);
  const ideas = [];

  for (let i = 0; i < count; i++) {
    const page = chosen[i];
    const format = formatForIndex(trend, i);
    const scenes = buildScenes({ context, page, format });
    const targetSec = Math.round((scenes.reduce((sum, scene) => sum + scene.dur, 0) + 600) / 1000);
    ideas.push({
      id: `idea-${i + 1}`,
      title: `${context.title} - ${page.title}`,
      hook: scenes[0].text,
      angle: page.title,
      format: format.format,
      formatLabel: format.formatLabel,
      formatDna: format,
      trend: format,
      sourceBook: slug,
      loopable: true,
      targetSec,
      scenes,
    });
  }

  return {
    slug,
    bookContext: {
      title: context.title,
      pages: context.pages.map((page) => page.title),
      pageCount: context.pages.length,
    },
    trend,
    ideas,
    generatedAt: new Date().toISOString(),
  };
}
