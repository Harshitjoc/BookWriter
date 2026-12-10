import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { group, ok, report, safeRm, writeFileRetry } from './harness.mjs';
import {
  licenseAllowsCommercialModify, shapeOpenverse, searchOpenverse,
  findFreeImage, ensurePhotoFile, readLicenseSidecar, sidecarPath,
  writeLicenseSidecar, creditLine,
} from '../src/engine/tools/lib/free-images.mjs';
import { normalizeStoryboard, validateStoryboard } from '../src/shared/storyboard.js';
import { buildFilmHtml, visualMarkup } from '../src/engine/tools/make-video.mjs';

group('a licence a published video can carry');
ok('CC BY is allowed', licenseAllowsCommercialModify('CC BY 4.0'));
ok('CC BY-SA is allowed', licenseAllowsCommercialModify('CC BY-SA 3.0'));
ok('CC0 is allowed', licenseAllowsCommercialModify('CC0'));
ok('public domain is allowed', licenseAllowsCommercialModify('Public domain'));
ok('NC is refused', !licenseAllowsCommercialModify('CC BY-NC 4.0'));
ok('ND is refused', !licenseAllowsCommercialModify('CC BY-ND 2.0'));
ok('unknown terms are refused', !licenseAllowsCommercialModify('Custom EULA'));
ok('no licence is not allowed', !licenseAllowsCommercialModify(''));

group('the search responses are shaped, then filtered');
const shaped = shapeOpenverse({
  results: [
    { url: 'https://img/one.jpg', license: 'by', license_version: '4.0', creator: 'Ada', foreign_landing_url: 'https://src/one', width: 1600 },
    { url: 'https://img/two.jpg', license: 'by-nc', license_version: '4.0', creator: 'Bo', width: 1600 },
  ],
});
ok('both entries are shaped', shaped.length === 2);
ok('the licence line carries its version', shaped[0].license === 'BY 4.0');

const openverseHits = await searchOpenverse('a dish resting', {
  fetchImpl: async () => ({
    ok: true, status: 200,
    json: async () => ({ results: shaped.map((e) => ({
      url: e.url, license: e.license.split(' ')[0].toLowerCase(), license_version: e.license.split(' ')[1],
      creator: e.creator, foreign_landing_url: e.sourcePage, width: e.width,
    })) }),
  }),
});
ok('openverse keeps only usable licences',
  openverseHits.length === 1 && openverseHits[0].creator === 'Ada', JSON.stringify(openverseHits));

let wmCalled = false;
const wmHit = await findFreeImage('a sourdough loaf', {
  fetchImpl: async (url) => {
    if (/openverse/.test(url)) {
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    }
    wmCalled = true;
    return {
      ok: true, status: 200,
      json: async () => ({ query: { pages: {
        1: { imageinfo: [{
          thumburl: 'https://commons/f.jpg', width: 1200, height: 800,
          descriptionurl: 'https://commons/page',
          extmetadata: {
            LicenseShortName: { value: 'CC BY-SA 4.0' },
            Artist: { value: '<b>Ada</b> <i>Lovelace</i>' },
          },
        }] },
      } } }),
    };
  },
});
ok('wikimedia covers when openverse is empty', !!wmHit && wmHit.source === 'wikimedia');
ok('the commons was really asked', wmCalled);
ok('the artist html is stripped', wmHit.creator === 'Ada Lovelace');

group('a photo is fetched with its attribution');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-photo-'));
const imgBytes = Buffer.alloc(2400, 7);
const freeFetcher = async (url) => {
  if (/openverse/.test(url)) {
    return { ok: true, status: 200, json: async () => ({ results: [
      { url: 'https://img/dish.jpg', license: 'by', license_version: '3.0', creator: 'Ada', foreign_landing_url: 'https://src/dish', width: 900 },
    ] }) };
  }
  const ab = imgBytes.buffer.slice(imgBytes.byteOffset, imgBytes.byteOffset + imgBytes.byteLength);
  return { ok: true, status: 200, arrayBuffer: async () => ab };
};
const got = await ensurePhotoFile({
  src: 'photos/dish.jpg', prompt: 'a dish resting', photosDir: dir,
  fetchImpl: freeFetcher,
  generate: async () => { throw new Error('generation must not run when search succeeds'); },
});
ok('the photo was fetched free', got.fetched === true && fs.existsSync(got.file), got.file);
ok('the sidecar is beside the file', fs.existsSync(sidecarPath(got.file)));
ok('the sidecar records the licence', readLicenseSidecar(got.file)?.license === 'BY 3.0');
ok('the credit line carries creator and licence', /Ada/.test(got.credit) && /BY 3\.0/.test(got.credit), got.credit);
ok('the file really is the downloaded bytes',
  fs.readFileSync(got.file).equals(imgBytes));

const cached = await ensurePhotoFile({
  src: 'photos/dish.jpg', photosDir: dir,
  fetchImpl: async () => { throw new Error('no network in the cache path'); },
  generate: async () => { throw new Error('generation must not run for a cached photo'); },
});
ok('a photo on record is not fetched again', cached.fetched === false && cached.file === got.file);

group('a photo without an attribution cannot be filmed');
writeFileRetry(path.join(dir, 'bare.jpg'), imgBytes);
let bareErr = '';
try {
  await ensurePhotoFile({
    src: 'photos/bare.jpg', photosDir: dir,
    fetchImpl: async () => { throw new Error('no network'); },
    generate: async () => true,
  });
} catch (e) { bareErr = e.message; }
ok('the bare file is named as the failure', /sidecar/.test(bareErr), bareErr);

group('AI generation covers when search finds nothing');
const emptyFetcher = async (url) => ({
  ok: true, status: 200,
  json: async () => (/openverse/.test(url) ? { results: [] } : {}),
});
let aiQuery = '';
const aiResult = await ensurePhotoFile({
  src: 'photos/plant.jpg', prompt: 'a plant beside its companion', photosDir: dir,
  fetchImpl: emptyFetcher,
  generate: async (query, file) => {
    aiQuery = query;
    writeFileRetry(file, imgBytes);
    writeLicenseSidecar(file, { creator: 'AI generation', license: 'generated for this book', source: 'generated', query });
    return true;
  },
});
ok('the generated photo is filmedable', aiResult.fetched === true && fs.existsSync(aiResult.file));
ok('the prompt became the search query', aiQuery === 'a plant beside its companion', aiQuery);
ok('the generated credit is honest', /AI generation/.test(aiResult.credit), aiResult.credit);

group('the storyboard schema knows photo scenes');
const photoBoard = normalizeStoryboard({
  title: 'A test video',
  scenes: [
    { id: 'open', narration: 'The dish rests on the table.', caption: 'the dish',
      visual: { kind: 'photo', src: 'photos/dish.jpg', prompt: 'a dish resting' } },
    { id: 'idea', narration: 'The diagram carries the idea itself.', caption: 'the idea',
      visual: { kind: 'diagram', shape: 'row' } },
  ],
});
const photoCheck = validateStoryboard(photoBoard);
ok('a photo plan validates', photoCheck.ok, photoCheck.errors.join(', '));

const badSrcs = ['dish.jpg', 'photos/../secret.jpg', 'photos/x.gif', '', 'photos/a/b.jpg'];
ok('a bad photo src is refused', badSrcs.every((src) => {
  const board = normalizeStoryboard({ title: 't', scenes: [
    { id: 'p', narration: 'The dish rests on the table.', caption: 'the dish', visual: { kind: 'photo', src } },
  ] });
  return !validateStoryboard(board).ok;
}), 'each bad src must fail');

const animPhoto = normalizeStoryboard({ title: 't', scenes: [
  { id: 'p', narration: 'The dish rests on the table.', caption: 'the dish',
    visual: { kind: 'photo', src: 'photos/dish.jpg', animate: 'wave' } },
] });
ok('a photo cannot animate', !validateStoryboard(animPhoto).ok);

const photoHeavy = normalizeStoryboard({ title: 't', scenes: [
  { id: 'a', narration: 'The first dish rests.', caption: 'one', visual: { kind: 'photo', src: 'photos/a.jpg' } },
  { id: 'b', narration: 'The second dish rests.', caption: 'two', visual: { kind: 'photo', src: 'photos/b.jpg' } },
  { id: 'c', narration: 'The third dish rests.', caption: 'three', visual: { kind: 'photo', src: 'photos/c.jpg' } },
  { id: 'd', narration: 'The diagram carries the idea.', caption: 'idea', visual: { kind: 'diagram', shape: 'row' } },
] });
const heavyCheck = validateStoryboard(photoHeavy);
ok('a photo-heavy plan still films, but is warned', heavyCheck.ok &&
  heavyCheck.warnings.some((w) => /third of the scenes are photos/.test(w)), heavyCheck.warnings.join('; '));

group('the film knows where photos and credits go');
ok('a photo frame is full bleed', /photo-visual/.test(
  visualMarkup({ visual: { kind: 'photo', src: 'photos/dish.jpg' } })));
const look = {
  paper: '#FAFAFC', ink: '#1A1A2E', muted: '#5B6472', accent: '#6366F1', signal: '#0D9488',
  bodyFont: 'Inter, sans-serif', titleFont: 'Inter, sans-serif', titleWeight: '600',
};
const filmHtml = buildFilmHtml({
  board: { title: 't', scenes: [{ id: 'a' }, { id: 'z' }] },
  look, size: { width: 1280, height: 720 },
  visuals: ['<div></div>', '<div></div>'],
  credits: ['Ada Lovelace — CC BY 4.0 (dish.jpg)'],
});
ok('the credits ride the final frame only', /film-credits/.test(filmHtml) && /Ada Lovelace/.test(filmHtml));
ok('the earlier frame carries no credits', (filmHtml.match(/film-credits/g) || []).length === 1);

group('the credit line reads like an attribution');
ok('a real credit names the creator', creditLine({ creator: 'Ada', license: 'CC BY 4.0' }, 'photos/dish.jpg') === 'Ada — CC BY 4.0 (dish.jpg)');
ok('an unknown creator is dropped', creditLine({ creator: 'unknown', license: 'CC0' }, 'photos/x.jpg') === 'CC0 (x.jpg)');

safeRm(dir, { recursive: true, force: true });
report('photos');
