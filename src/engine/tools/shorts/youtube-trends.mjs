import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchTranscript } from 'youtube-transcript';
import { writeFileRetry } from '../lib/write-file.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const CACHE_DIR = path.join(ROOT, '.scratch', 'shorts');
const CACHE_FILE = path.join(CACHE_DIR, 'youtube-catalog.json');
const CACHE_TTL_MS = 1000 * 60 * 60 * 12;

export const YOUTUBE_FORMATS = [
  {
    id: 'direct-reframe',
    title: 'Direct reframe',
    format: 'direct-reframe',
    formatLabel: 'direct address + one reframe',
    reason: 'A calm, direct claim about the viewer, one concrete analogy, then a reframe they can repeat.',
    tags: ['relatable', 'authority', 'one-idea', 'loop'],
    fit: ['life', 'fair', 'unfair', 'fairness', 'happiness', 'psychology', 'self', 'control', 'luck', 'effort', 'entitlement', 'myth', 'expectation'],
    reference: {
      title: "Want To Be Happy? Don't Make This Mistake",
      channel: 'Dr Julie',
      url: 'https://www.youtube.com/shorts/J4bAg2cRwX4',
      id: 'J4bAg2cRwX4',
      views: 31775306,
      published: '2022-07-26',
    },
    evidence: 'public transcript',
    observed: {
      durationSec: 54.9,
      cues: 25,
      words: 162,
      wpm: 177,
      opening: "don't make this mistake when you're working on your own happiness",
      closing: "i'm a psychologist follow for more",
      hasCta: true,
      hasQuestion: false,
    },
    structure: [
      { role: 'hook', at: '0-3s', move: 'name the mistake before the viewer can scroll' },
      { role: 'picture', at: '3-10s', move: 'put the viewer in a familiar scene' },
      { role: 'analogy', at: '10-35s', move: 'carry the idea with one concrete object' },
      { role: 'turn', at: '35-48s', move: 'show why the obvious fix fails' },
      { role: 'payoff', at: '48-55s', move: 'one sentence that resolves the loop' },
    ],
    timing: { hookMs: 1800, contextMs: 2800, turnMs: 2800, ideaMs: 3200, payoffMs: 3600, loopMs: 2400 },
    captions: { wordsPerLine: 4, emphasis: 'keyword' },
    sfxPlan: ['pop', 'whoosh', 'swoosh', 'click', 'impact'],
    loop: 'So why do we still expect otherwise?',
    score: 98,
  },
  {
    id: 'cinematic-lesson',
    title: 'Cinematic lesson',
    format: 'cinematic-lesson',
    formatLabel: 'cinematic claim + emotional turn',
    reason: 'A strong first line, a slow build, and an ending that makes the viewer watch it again.',
    tags: ['motivational', 'cinematic', 'emotional', 'loop'],
    fit: ['life', 'meaning', 'purpose', 'fear', 'death', 'strength', 'resilience', 'acceptance', 'freedom', 'reality'],
    reference: {
      title: 'What we see is not always true',
      channel: null,
      url: 'https://www.youtube.com/shorts/lpfR6p0Ej7Y',
      id: 'lpfR6p0Ej7Y',
      views: 139963116,
      published: '2023-05-20',
    },
    evidence: 'public metadata and snippet',
    observed: {
      durationSec: null,
      cues: null,
      words: null,
      wpm: null,
      opening: null,
      closing: null,
      hasCta: false,
      hasQuestion: false,
    },
    structure: [
      { role: 'hook', at: '0-3s', move: 'state the uncomfortable claim as fact' },
      { role: 'scene', at: '3-9s', move: 'one visual world, no explanation yet' },
      { role: 'turn', at: '9-15s', move: 'show the cost of the old view' },
      { role: 'payoff', at: '15-20s', move: 'land the reframe and cut before the credits' },
    ],
    timing: { hookMs: 2000, contextMs: 3200, turnMs: 3200, ideaMs: 3600, payoffMs: 4000, loopMs: 2600 },
    captions: { wordsPerLine: 4, emphasis: 'phrase' },
    sfxPlan: ['impact', 'whoosh', 'whoomp', 'swoosh', 'impact'],
    loop: 'So what would change if you accepted it?',
    score: 97,
  },
  {
    id: 'rapid-list',
    title: 'Rapid list',
    format: 'rapid-list',
    formatLabel: 'rapid numbered list',
    reason: 'Fast cues, clear labels, and a last item that lands harder than the first two.',
    tags: ['list', 'fast', 'pattern-interrupt', 'rewatch'],
    fit: ['psychology', 'tricks', 'tips', 'social', 'people', 'manipulation', 'habit', 'attention'],
    reference: {
      title: 'Psychology TRICKS you can use to MESS with people!',
      channel: 'Its.Blanko',
      url: 'https://www.youtube.com/shorts/2H6aC6kd-qU',
      id: '2H6aC6kd-qU',
      views: 19251319,
      published: '2022-09-12',
    },
    evidence: 'public transcript',
    observed: {
      durationSec: 58.6,
      cues: 32,
      words: 244,
      wpm: 250,
      opening: 'psychology tricks that you can use to really mess with people',
      closing: 'they have respond with oh I can tell that will really mess them up',
      hasCta: false,
      hasQuestion: false,
    },
    structure: [
      { role: 'hook', at: '0-2s', move: 'promise a count and start the first item immediately' },
      { role: 'item 1', at: '2-8s', move: 'one action, one result, no setup' },
      { role: 'item 2', at: '8-15s', move: 'change the shot before attention drops' },
      { role: 'item 3', at: '15-22s', move: 'save the strongest or weirdest item for last' },
      { role: 'loop', at: '22-25s', move: 'end on a line that points back to item one' },
    ],
    timing: { hookMs: 1600, contextMs: 2400, turnMs: 2400, ideaMs: 2800, payoffMs: 2800, loopMs: 2000 },
    captions: { wordsPerLine: 3, emphasis: 'action' },
    sfxPlan: ['pop', 'tick', 'whoosh', 'tick', 'impact'],
    loop: 'Which one did you miss?',
    score: 96,
  },
  {
    id: 'curiosity-demo',
    title: 'Curiosity demo',
    format: 'curiosity-demo',
    formatLabel: 'curiosity gap + demonstration',
    reason: 'Ask the viewer to do something, reveal the result, then explain the mechanism.',
    tags: ['curiosity', 'demo', 'science', 'reveal'],
    fit: ['science', 'research', 'brain', 'mind', 'curiosity', 'mystery', 'card', 'chance', 'luck'],
    reference: {
      title: 'The Forsaken Card',
      channel: 'Vsauce',
      url: 'https://www.youtube.com/shorts/uZy3pA8904g',
      id: 'uZy3pA8904g',
      views: 13809873,
      published: '2023-04-01',
    },
    evidence: 'public transcript',
    observed: {
      durationSec: 59.8,
      cues: 24,
      words: 171,
      wpm: 172,
      opening: 'think of a card and now whisper the name of the card into your phone microphone',
      closing: 'to be not liked and to be not thought of at all',
      hasCta: false,
      hasQuestion: true,
    },
    structure: [
      { role: 'hook', at: '0-3s', move: 'give the viewer an action they can do now' },
      { role: 'reveal', at: '3-8s', move: 'show a result that feels impossible' },
      { role: 'explain', at: '8-20s', move: 'name the mechanism without losing the mystery' },
      { role: 'twist', at: '20-25s', move: 'turn the result into a larger idea' },
    ],
    timing: { hookMs: 1800, contextMs: 3000, turnMs: 3000, ideaMs: 3400, payoffMs: 3800, loopMs: 2400 },
    captions: { wordsPerLine: 4, emphasis: 'reveal' },
    sfxPlan: ['pop', 'whoosh', 'click', 'impact', 'swoosh'],
    loop: 'So why does it still surprise us?',
    score: 95,
  },
  {
    id: 'micro-tip',
    title: 'Micro tip',
    format: 'micro-tip',
    formatLabel: 'one-second demo',
    reason: 'A tiny action, shown immediately, with a payoff the viewer can use today.',
    tags: ['quick', 'tutorial', 'save', 'demo'],
    fit: ['tip', 'quick', 'fix', 'hack', 'manipulation', 'smile', 'body', 'language', 'confidence'],
    reference: {
      title: 'delay your smile under one second #manipulation',
      channel: null,
      url: 'https://www.youtube.com/shorts/BFg5wfJR6rM',
      id: 'BFg5wfJR6rM',
      views: 7620000,
      published: null,
    },
    evidence: 'public metadata and snippet',
    observed: {
      durationSec: null,
      cues: null,
      words: null,
      wpm: null,
      opening: null,
      closing: null,
      hasCta: false,
      hasQuestion: false,
    },
    structure: [
      { role: 'hook', at: '0-2s', move: 'name the action in under one second' },
      { role: 'demo', at: '2-6s', move: 'show the action, not a description of it' },
      { role: 'payoff', at: '6-12s', move: 'name the social result' },
      { role: 'loop', at: '12-14s', move: 'invite one attempt' },
    ],
    timing: { hookMs: 1600, contextMs: 2400, turnMs: 2600, ideaMs: 2800, payoffMs: 3200, loopMs: 2000 },
    captions: { wordsPerLine: 3, emphasis: 'action' },
    sfxPlan: ['click', 'pop', 'whoosh', 'impact', 'tick'],
    loop: 'Try it once.',
    score: 94,
  },
  {
    id: 'book-idea',
    title: 'One idea from one book',
    format: 'book-idea',
    formatLabel: 'book idea + page turn',
    reason: 'One page, one idea, one reason to read it. The book argues with the reader, not with a summary.',
    tags: ['book', 'idea', 'read', 'save'],
    fit: ['book', 'page', 'idea', 'read', 'summary', 'chapter', 'author'],
    reference: {
      title: 'Public book-summary Shorts trend',
      channel: null,
      url: null,
      id: null,
      views: null,
      published: null,
    },
    evidence: 'public book-summary Shorts trend',
    observed: {
      durationSec: null,
      cues: null,
      words: null,
      wpm: null,
      opening: null,
      closing: null,
      hasCta: false,
      hasQuestion: false,
    },
    structure: [
      { role: 'hook', at: '0-3s', move: 'name the book idea as a claim' },
      { role: 'page', at: '3-9s', move: 'show the page as the proof' },
      { role: 'turn', at: '9-15s', move: 'say what the reader has been getting wrong' },
      { role: 'payoff', at: '15-18s', move: 'close on the repeatable line' },
    ],
    timing: { hookMs: 1600, contextMs: 2800, turnMs: 2800, ideaMs: 3200, payoffMs: 3400, loopMs: 2200 },
    captions: { wordsPerLine: 4, emphasis: 'idea' },
    sfxPlan: ['pop', 'whoosh', 'swoosh', 'click', 'impact'],
    loop: 'One page. One idea.',
    score: 90,
  },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeCache(formats) {
  try {
    ensureDir(CACHE_DIR);
    writeFileRetry(CACHE_FILE, `${JSON.stringify({ savedAt: new Date().toISOString(), formats }, null, 2)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

function cacheIsFresh(cache, ttlMs) {
  const at = Date.parse(cache?.savedAt || '');
  return Number.isFinite(at) && Date.now() - at < ttlMs;
}

export function extractVideoId(input) {
  const text = String(input || '').trim();
  const match = text.match(/(?:youtu\.be\/|youtube\.com\/(?:shorts\/|watch\?v=|embed\/|live\/))([A-Za-z0-9_-]{11})/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{11}$/.test(text) ? text : null;
}

export function analyzeCues(cues) {
  const clean = (Array.isArray(cues) ? cues : [])
    .map((cue) => String(cue?.text || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const text = clean.join(' ');
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const lastMs = (Array.isArray(cues) ? cues : []).reduce(
    (max, cue) => Math.max(max, (Number(cue?.offset) || 0) + (Number(cue?.duration) || 0)),
    0,
  );
  const durationSec = lastMs > 0 ? Math.round(lastMs / 100) / 10 : null;
  const wpm = durationSec && durationSec > 0 ? Math.round((words / durationSec) * 60) : null;
  const tail = text.split(/\s+/).slice(-24).join(' ');
  return {
    durationSec,
    cues: clean.length,
    words,
    wpm,
    opening: text.split(/\s+/).slice(0, 12).join(' ') || null,
    closing: text.split(/\s+/).slice(-14).join(' ') || null,
    hasCta: /\b(follow|subscribe|comment|save|share|link in bio)\b/i.test(tail),
    hasQuestion: /\?/.test(text),
    hasList: /\b(one|two|three|first|second|third|next)\b/i.test(text),
  };
}

async function fetchOEmbed(id, timeoutMs = 5000) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`oembed ${response.status}`);
  return response.json();
}

export async function analyzeReference(input) {
  const id = extractVideoId(input);
  if (!id) throw new Error(`not a YouTube video: ${input}`);
  const [transcript, meta] = await Promise.allSettled([
    fetchTranscript(id, { lang: 'en' }),
    fetchOEmbed(id),
  ]);
  return {
    id,
    url: `https://www.youtube.com/shorts/${id}`,
    title: meta.status === 'fulfilled' ? meta.value?.title || null : null,
    channel: meta.status === 'fulfilled' ? meta.value?.author_name || null : null,
    analysis: transcript.status === 'fulfilled' ? analyzeCues(transcript.value) : null,
    transcriptError: transcript.status === 'rejected' ? String(transcript.reason?.message || transcript.reason).split('\n')[0] : null,
    metaError: meta.status === 'rejected' ? String(meta.reason?.message || meta.reason).split('\n')[0] : null,
  };
}

async function refreshCatalog() {
  const formats = clone(YOUTUBE_FORMATS);
  let ok = 0;
  await Promise.all(formats.map(async (format) => {
    const id = format.reference?.id;
    if (!id) return;
    const [transcript, meta] = await Promise.allSettled([
      fetchTranscript(id, { lang: 'en' }),
      fetchOEmbed(id),
    ]);
    if (meta.status === 'fulfilled') {
      format.reference.title = meta.value?.title || format.reference.title;
      format.reference.channel = meta.value?.author_name || format.reference.channel;
    }
    if (transcript.status === 'fulfilled') {
      const analysis = analyzeCues(transcript.value);
      format.observed = { ...format.observed, ...analysis };
      format.reference.analysis = analysis;
      format.evidence = 'public transcript';
      ok++;
    }
  }));
  if (ok === 0) throw new Error('no YouTube transcript could be read');
  writeCache(formats);
  return formats;
}

async function loadCatalog({ offline = false, refresh = false, ttlMs = CACHE_TTL_MS } = {}) {
  const cache = readCache();
  if (offline) return clone(YOUTUBE_FORMATS);
  if (!refresh && cache?.formats && cacheIsFresh(cache, ttlMs)) return clone(cache.formats);
  try {
    return await refreshCatalog();
  } catch {
    return cache?.formats ? clone(cache.formats) : clone(YOUTUBE_FORMATS);
  }
}

function buildTerms({ niche, book, keywords = [] }) {
  const raw = [niche, book, ...keywords]
    .filter(Boolean)
    .map((value) => (typeof value === 'string' ? value : value.title || ''))
    .join(' ')
    .toLowerCase();
  return new Set(raw.match(/[a-z0-9]{4,}/g) || []);
}

function scoreFormat(format, terms) {
  let hits = 0;
  for (const term of terms) {
    if (format.fit.includes(term) || format.tags.includes(term) || format.format.includes(term)) hits++;
  }
  return Math.round((Number(format.score) || 0) + hits * 7);
}

export async function discoverYoutubeFormats({
  niche, book, keywords = [], limit = 8, offline = false, refresh = false, ttlMs = CACHE_TTL_MS,
} = {}) {
  const catalog = await loadCatalog({ offline, refresh, ttlMs });
  const terms = buildTerms({ niche, book, keywords });
  const source = offline ? 'youtube-format-catalog' : 'youtube-public-catalog';
  const ranked = catalog
    .map((format) => ({ ...format, source: format.source || source, score: scoreFormat(format, terms) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return {
    niche: niche || book || 'general',
    discoveredAt: new Date().toISOString(),
    source: offline ? 'youtube-format-catalog' : 'youtube-public-catalog',
    trends: ranked.slice(0, limit),
    evergreen: ranked,
  };
}

export async function pickYoutubeFormatForBook(book, bookData, { offline = false, trend, refresh = false } = {}) {
  if (trend && typeof trend === 'object') return trend;

  const bookTitle = bookData?.title || book || 'general';
  const pageTitles = (bookData?.pages || [])
    .map((page) => (typeof page === 'string' ? page : page?.title))
    .filter(Boolean);
  const found = await discoverYoutubeFormats({
    niche: bookTitle,
    book,
    keywords: [bookTitle, ...pageTitles],
    offline,
    refresh,
    limit: 8,
  });
  const base = found.trends[0] || YOUTUBE_FORMATS[0];

  if (typeof trend === 'string' && trend.trim()) {
    const text = trend.trim();
    const id = extractVideoId(text);
    if (!id) {
      return {
        ...base,
        id: 'custom-trend',
        title: text,
        reason: 'The trend you named on the command line.',
        source: 'command-line',
        score: 100,
      };
    }
    const reference = offline ? null : await analyzeReference(text).catch(() => null);
    return {
      ...base,
      id: 'custom-youtube',
      title: reference?.title || `YouTube reference ${id}`,
      reason: 'The public YouTube reference you supplied.',
      source: reference?.analysis ? 'youtube-transcript' : 'youtube-reference',
      reference: {
        ...base.reference,
        id,
        url: `https://www.youtube.com/shorts/${id}`,
        title: reference?.title || base.reference?.title || null,
        channel: reference?.channel || null,
        analysis: reference?.analysis || null,
      },
      observed: reference?.analysis || base.observed,
      score: 100,
    };
  }

  return base;
}

export const discoverTrends = discoverYoutubeFormats;
export const pickTrendForBook = pickYoutubeFormatForBook;
