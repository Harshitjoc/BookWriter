/* ==========================================================================
   test/autoplan.test.mjs  —  zero-touch planning: the book briefs its own film
   --------------------------------------------------------------------------
   Phase 7 of the animated-video work. Step 1 is deterministic (a few compares
   over the board, no model, no cost); step 2 is the existing storyboard
   planner. These tests pin both halves, the CLI/HTTP seams around them, and
   the one rule neither may break: an open fact is pointed at, never stated.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { group, ok, report, withServer, withScratch, fakeModel, safeRm, ROOT } from './harness.mjs';
import { readBoard, autoBrief, autoPlanBook } from '../src/engine/tools/lib/board.mjs';

const stubModel = ({ answer = null } = {}) => async (_url, opts) => {
  const body = JSON.parse(opts.body);
  const user = (body.messages || []).map((m) => m.content).join('\n');
  let text = answer;
  if (text == null) {
    const m = user.match(/NUMBER OF SCENES: exactly (\d+)/);
    const n = m ? Number(m[1]) : 3;
    text = JSON.stringify({
      title: 'A stub video',
      aspect: '16:9',
      scenes: Array.from({ length: n }, (_, i) => ({
        id: `s${i + 1}`,
        narration: `This is scene number ${i + 1}, and it says exactly one thing.`,
        caption: `Scene ${i + 1}`,
        visual: { kind: 'page', page: 1 },
        holdMs: 500,
        transition: 'cut',
      })),
    });
  }
  const isPlan = /storyboard editor/.test((body.messages || []).map((m) => m.content).join('\n'));
  return { ok: true, json: async () => ({ choices: [{ message: { content: isPlan ? text : 'x' } }] }) };
};

const synthetic = () => ({
  title: 'A small book',
  parts: [],
  pages: [
    { n: 1, title: 'Cover', part: null, diagram: false, facts: 0, factTexts: [], excerpt: 'A small book.' },
    { n: 2, title: 'The queue', part: 'Mechanisms', diagram: true, facts: 0, factTexts: [], excerpt: 'Work waits in the queue.' },
    { n: 3, title: 'The fix', part: 'Mechanisms', diagram: true, facts: 1, factTexts: ['the exact fee'], excerpt: 'The fee is [open fact].' },
    { n: 4, title: 'A story', part: 'Story', diagram: false, facts: 0, factTexts: [], excerpt: 'One person, one evening.' },
  ],
  totals: { pages: 4, listed: 3, diagrams: 2, photos: 0, facts: 1 },
});

group('the brief picks from the board, not from a mood');
{
  const one = autoBrief(synthetic());
  const two = autoBrief(synthetic());
  ok('the same board always yields the same brief', JSON.stringify(one) === JSON.stringify(two));
  ok('the part with the most drawings leads', one.topic === 'Mechanisms', one.topic);
  ok('the scene count is filmable', one.scenes >= 6 && one.scenes <= 10, `${one.scenes}`);
  ok('the drawn pages are the focus', one.focusPages.map((p) => p.n).join(',') === '2,3');
  ok('the source quotes the book, page by page', /page 2 "The queue"/.test(one.source) && /Work waits/.test(one.source));
  ok('an open fact is named and kept open', /NEVER state an open fact/.test(one.extraBrief) && /exact fee/.test(one.extraBrief));
  ok('the source never quotes the missing fact as a fact', /\[open fact\]/.test(one.source));

  let refused = false;
  try { autoBrief({ title: 'Empty', pages: [] }); }
  catch (e) { refused = /has no pages/.test(e.message); }
  ok('a book with no pages is refused, with a reason', refused);

  const noParts = autoBrief({
    title: 'Loose pages',
    pages: [
      { n: 1, title: 'One', part: null, diagram: false, facts: 0, factTexts: [], excerpt: '' },
      { n: 2, title: 'Two', part: null, diagram: true, facts: 0, factTexts: [], excerpt: '' },
    ],
  });
  ok('without parts the book title is the topic', noParts.topic === 'Loose pages');
  ok('without parts the drawn page still leads', noParts.focusPages[0].n === 2);
}

await withScratch(async () => {
  const dir = path.join(ROOT, 'books', 'uitest');

  group('the board is read from the interior source');
  {
    const board = readBoard(dir);
    ok('the board carries the book title', typeof board.title === 'string' && board.title.length > 0, board.title);
    ok('the board has pages', board.pages.length > 0, `${board.pages.length}`);
    ok('every page has a number and a title', board.pages.every((p) => p.n >= 1 && p.title));
    ok('listed pages know their part', board.pages.some((p) => p.listed && p.part));
    ok('the totals match the pages', board.totals.pages === board.pages.length
      && board.totals.facts === board.pages.reduce((a, p) => a + p.facts, 0));
  }

  group('the auto plan goes through the one existing planner');
  {
    let seen = '';
    const recorder = async (url, opts) => {
      seen = JSON.parse(opts.body).messages.map((m) => m.content).join('\n');
      return stubModel()(url, opts);
    };
    const out = await autoPlanBook({
      bookDir: dir, scenes: 3, provider: 'ollama', fetchImpl: recorder,
    });
    ok('the planner was asked for the requested scene count', out.storyboard.scenes.length === 3);
    ok('the returned plan validates', out.validation.ok === true);
    ok('the brief reached the prompt', /THE BOOK'S OWN MATERIAL/.test(seen));
    ok('the book pages reached the prompt as source', /THE BOOK BOARD/.test(seen));
    ok('the result carries the board and the brief', !!out.board?.pages?.length && !!out.brief?.topic);

    let refused = false;
    try {
      await autoPlanBook({ bookDir: dir, provider: 'openai', fetchImpl: stubModel() });
    } catch (e) { refused = /paid|allowPaid|key/i.test(e.message); }
    ok('a paid planner needs permission even on the auto path', refused);
  }

  group('the server plans without saving');
  {
    const fake = await fakeModel({
      content: (body) => {
        const user = (body?.messages || []).map((m) => m.content).join('\n');
        const hit = user.match(/NUMBER OF SCENES: exactly (\d+)/);
        const n = hit ? Number(hit[1]) : 3;
        return JSON.stringify({
          title: 'Planned on the server',
          aspect: '16:9',
          scenes: Array.from({ length: n }, (_, i) => ({
            id: `s${i + 1}`,
            narration: `This is scene number ${i + 1}, and it says exactly one thing.`,
            caption: `Scene ${i + 1}`,
            visual: { kind: 'page', page: 1 },
            holdMs: 500,
            transition: 'cut',
          })),
        });
      },
    });

    try {
      await withServer(async (base) => {
        const planFile = path.join(dir, 'storyboard.json');
        if (fs.existsSync(planFile)) fs.unlinkSync(planFile);

        const res = await fetch(`${base}/api/video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ book: 'uitest', action: 'autoplan', provider: 'ollama', scenes: 3 }),
        });
        const body = await res.json();
        ok('autoplan answers with a plan', res.status === 200, `${res.status}`);
        ok('the plan validates', body.validation?.ok === true);
        ok('the plan has the requested scenes', body.storyboard?.scenes?.length === 3);
        ok('the response names what the film is about', typeof body.brief?.topic === 'string' && body.brief.topic.length > 0, body.brief?.topic);
        ok('the server reports the book length', body.pages > 0, `${body.pages}`);
        ok('autoplan never writes the plan', !fs.existsSync(planFile));

        const gone = await fetch(`${base}/api/video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ book: 'no-such-book', action: 'autoplan' }),
        });
        ok('an unknown book is a 404', gone.status === 404, `${gone.status}`);

        const wrong = await fetch(`${base}/api/video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ book: 'uitest', action: 'film' }),
        });
        ok('only autoplan is accepted on POST /api/video', wrong.status === 400, `${wrong.status}`);

        const paid = await fetch(`${base}/api/video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ book: 'uitest', action: 'autoplan', provider: 'openai' }),
        });
        ok('a paid provider without permission is refused', paid.status === 400, `${paid.status}`);
      }, { OLLAMA_BASE_URL: fake.baseUrl, OLLAMA_MODEL: 'fake-model' });
    } finally {
      await fake.close();
    }
  }
});

group('the film tool says how to get a plan');
{
  const os = await import('node:os');
  const { makeVideo } = await import('../src/engine/tools/make-video.mjs');
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-autoplan-'));
  let message = '';
  try {
    await makeVideo({ bookDir: empty, log: () => {} });
  } catch (e) { message = e.message; }
  finally { safeRm(empty, { recursive: true, force: true }); }
  ok('a book with no plan fails before drawing', /no storyboard/.test(message), message);
  ok('the failure offers the zero-touch path', /--auto/.test(message), message);
}

report('AUTOPLAN');
