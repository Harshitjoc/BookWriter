import { group, ok, report } from './harness.mjs';
import { discoverYoutubeFormats, pickYoutubeFormatForBook } from '../src/engine/tools/shorts/youtube-trends.mjs';
import { ideateShorts } from '../src/engine/tools/shorts/ideate.mjs';
import { normalizeShortsPlan, validateShortsPlan, estimateShortsDuration } from '../src/shared/shorts-schema.js';
import { buildShortsHtml } from '../src/engine/tools/shorts/renderer.mjs';

group('the trend layer researches video formats, not headlines');
const found = await discoverYoutubeFormats({ niche: 'life-is-not-fair', offline: true, limit: 6 });
ok('catalog returns formats', found.trends.length >= 5);
ok('no news source', !found.trends.some((t) => /news|rss|google-trends/i.test(t.source || '')));
ok('every trend has a public reference or evidence', found.trends.every((t) => t.reference?.url || t.evidence));
ok('the catalog includes real view counts', found.trends.some((t) => (t.reference?.views || 0) > 1000000));
ok('formats carry timing DNA', found.trends.every((t) => t.timing?.hookMs > 0));
ok('formats carry scene structure', found.trends.every((t) => Array.isArray(t.structure) && t.structure.length >= 3));
ok('the source is public catalog', found.source === 'youtube-format-catalog');
const picked = await pickYoutubeFormatForBook('life-is-not-fair', { title: 'Life Is Not Fair', pages: ['The Myth of Fairness', 'Unfair Events in Life', 'The Role of Luck and Circumstances'] }, { offline: true });
ok('a life and fair book picks a reframe format', ['direct-reframe', 'cinematic-lesson'].includes(picked.format), picked.format);
ok('the picked format keeps its reference', /youtube\.com\/shorts\//.test(picked.reference?.url || ''), picked.reference?.url);
ok('the picked format has timing', picked.timing?.hookMs > 0);

group('ideation builds viral structure from the book');
const result = await ideateShorts({ slug: 'life-is-not-fair', offline: true, maxIdeas: 2 });
ok('ideation returns ideas', result.ideas.length === 2);
const idea = result.ideas[0];
ok('the hook is 3 seconds or less', idea.scenes[0].dur <= 3000);
ok('the short is 15 to 25 seconds', idea.targetSec >= 15 && idea.targetSec <= 25);
ok('the short has six beats', idea.scenes.length === 6);
ok('the loop returns to the hook', idea.scenes.at(-1).visual.kind === 'loop-frame');
ok('ideas use page content', /myth|fair/i.test(idea.hook) || /myth|fair/i.test(idea.scenes[0].narration));
ok('each scene has narration', idea.scenes.every((s) => s.narration));

const plan = normalizeShortsPlan(idea, { fallbackTitle: result.bookContext.title });
const check = validateShortsPlan(plan);
ok('the plan validates', check.ok, check.errors.join(', '));
ok('the plan keeps the format DNA', (plan.format || plan.trend?.format) === picked.format);
ok('the plan keeps the reference', /youtube\.com/.test(plan.reference?.url || ''));
ok('duration estimate matches', estimateShortsDuration(plan) > 14000);

group('the renderer outputs the vertical frames');
const html = buildShortsHtml({ plan, size: { width: 1080, height: 1920 } });
ok('every scene becomes a frame', (html.match(/class="frame"/g) || []).length === plan.scenes.length);
ok('the hook frame exists', /class="scene hook\b/.test(html));
ok('the loop frame exists', /class="scene loop-frame\b/.test(html));
ok('the captions render', /class="caption"/.test(html));

report('shorts');
