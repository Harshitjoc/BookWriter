/* ==========================================================================
   free-images.mjs  -  a photo for a physical subject, found, not billed
   --------------------------------------------------------------------------
   Diagrams are code and figures are code; a photograph of a physical thing
   (a dish resting, a plant beside its companion, a posture) can be searched
   for instead of generated. This module searches free-licensed photo sources
   — Openverse first, Wikimedia Commons as the fallback — filters the result
   to licences that allow commercial use and modification, downloads the file,
   and writes a `.license.json` sidecar beside it so the attribution travels
   with the picture. When search finds nothing suitable the caller falls back
   to the AI providers in gen-image.mjs; the sidecar records that honestly.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileRetry, removeRetry } from './write-file.mjs';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const GEN_IMAGE = path.resolve(__dir, '..', 'gen-image.mjs');

const UA = 'paper-engine/1.0 (book video tool; photo for a physical subject)';

/* Licences a published video can carry: the creator allows commercial use and
   modification. Everything else — NC, ND, unknown terms — is refused, because
   a licence line nobody can read is not an attribution, it is a hope. */
export function licenseAllowsCommercialModify(license) {
  const s = String(license || '').toLowerCase().trim();
  if (/nc|nd/.test(s)) return false;   /* no-commercial, no-deriv: neither is allowed */
  /* Openverse names its licences bare ('by', 'by-sa', 'cc0', 'pdm'); Commons
     spells them out ('CC BY-SA 4.0', 'Public domain'). Both forms are matched. */
  return /^(cc0|pdm|pd\b|by\b|by-sa|cc by|public domain|attribution)/.test(s);
}

function stripHtml(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function entry({ url, license, creator, sourcePage, source, width = 0 }) {
  return { url, license, creator, sourcePage, source, width: Number(width) || 0 };
}

/** Openverse: licence-filtered at the source with commercial,modification. */
export function shapeOpenverse(json) {
  const results = Array.isArray(json?.results) ? json.results : [];
  return results.map((r) => entry({
    url: r.url,
    license: [r.license?.toUpperCase?.() || r.license, r.license_version]
      .filter(Boolean).join(' ').trim(),
    creator: stripHtml(r.creator) || 'unknown',
    sourcePage: r.foreign_landing_url || null,
    source: 'openverse',
    width: r.width,
  }));
}

/** Wikimedia Commons: search file namespace, read the licence metadata. */
export function shapeWikimedia(json) {
  const pages = json?.query?.pages ? Object.values(json.query.pages) : [];
  return pages.map((p) => {
    const info = Array.isArray(p.imageinfo) ? p.imageinfo[0] : null;
    const meta = info?.extmetadata || {};
    return entry({
      url: info?.thumburl || info?.url,
      license: stripHtml(meta.LicenseShortName?.value) || null,
      creator: stripHtml(meta.Artist?.value) || 'unknown',
      sourcePage: info?.descriptionurl || null,
      source: 'wikimedia',
      width: info?.width,
    });
  }).filter((e) => e.url);
}

function filterSuitable(entries, { minWidth = 640 } = {}) {
  return entries.filter((e) => e.url && licenseAllowsCommercialModify(e.license) && e.width >= minWidth);
}

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

export async function searchOpenverse(query, { fetchImpl = fetch, limit = 20 } = {}) {
  const url = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(query) +
    '&license_type=commercial,modification&page_size=' + limit;
  const json = await getJson(url, fetchImpl);
  return filterSuitable(shapeOpenverse(json));
}

export async function searchWikimedia(query, { fetchImpl = fetch, limit = 20 } = {}) {
  const url = 'https://commons.wikimedia.org/w/api.php?action=query' +
    '&generator=search&gsrnamespace=6&gsrlimit=' + limit +
    '&gsrsearch=' + encodeURIComponent(query) +
    '&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1600&format=json&origin=*';
  const json = await getJson(url, fetchImpl);
  return filterSuitable(shapeWikimedia(json));
}

/** Openverse first, Wikimedia as the fallback. Null when nothing suitable. */
export async function findFreeImage(query, opts = {}) {
  for (const search of [searchOpenverse, searchWikimedia]) {
    try {
      const hits = await search(query, opts);
      if (hits.length) return hits[0];
    } catch { /* a source being down is not a reason to give up */ }
  }
  return null;
}

export function sidecarPath(file) {
  return `${file}.license.json`;
}

export function writeLicenseSidecar(file, meta) {
  const record = {
    creator: meta.creator ?? null,
    license: meta.license ?? null,
    sourceUrl: meta.sourcePage ?? meta.sourceUrl ?? null,
    source: meta.source ?? null,
    query: meta.query ?? null,
    fetchedAt: meta.fetchedAt || new Date().toISOString(),
  };
  writeFileRetry(sidecarPath(file), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return record;
}

export function readLicenseSidecar(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(sidecarPath(file), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** The line an on-screen credits element carries for one photo. */
export function creditLine(meta, src) {
  const creator = meta?.creator && meta.creator !== 'unknown' ? meta.creator : '';
  const license = meta?.license || 'licence on record';
  return [creator, license].filter(Boolean).join(' — ') + (src ? ` (${path.basename(src)})` : '');
}

export async function downloadTo(url, file, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`could not download ${url}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error(`downloaded ${url}: too small to be a photo`);
  writeFileRetry(file, buf);
}

const IMAGE_PROVIDER_FALLBACK = 'gemini';

/** The AI path: gen-image.mjs with its default provider, then the metered
    key provider if the free one could not run. Writes its own sidecar. */
export async function generateWithAi(query, file, { log = () => {} } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const attempt = (provider) => new Promise((resolve) => {
    const child = spawn(process.execPath, [GEN_IMAGE, query, file, '--provider', provider], {
      windowsHide: true,
    });
    let tail = '';
    child.stdout.on('data', (d) => { tail += d; });
    child.stderr.on('data', (d) => { tail += d; });
    child.on('error', (e) => resolve({ ok: false, tail: String(e) }));
    child.on('close', (code) => resolve({ ok: code === 0, tail }));
  });
  log(`generating with AI (this can take a minute)...`);
  let r = await attempt('agy');
  if (!r.ok) {
    log(`the local generator could not run; trying the ${IMAGE_PROVIDER_FALLBACK} provider`);
    r = await attempt(IMAGE_PROVIDER_FALLBACK);
  }
  if (!r.ok) {
    log(String(r.tail || '').trim().split(/\r?\n/).slice(-4).join('\n'));
    return false;
  }
  writeLicenseSidecar(file, {
    creator: 'AI generation',
    license: `generated for this book (${r.tail.includes('gemini') ? IMAGE_PROVIDER_FALLBACK : 'agy'})`,
    source: 'generated',
    query,
  });
  return true;
}

/**
 * Make one photo scene filmable: the file and its sidecar exist by the end of
 * this call, or it throws. Free search first; AI generation as the fallback,
 * inside the same render click. `generate` is injectable so tests never run
 * the real generator, and `fetchImpl` so they never touch the network.
 */
export async function ensurePhotoFile({
  src, prompt, photosDir, log = () => {}, fetchImpl = fetch, generate = generateWithAi,
}) {
  const name = path.basename(String(src || ''));
  if (!name) throw new Error('a photo scene needs a src file name');
  const file = path.join(photosDir, name);
  const query = String(prompt || path.basename(name, path.extname(name))).trim();

  if (fs.existsSync(file)) {
    const meta = readLicenseSidecar(file);
    if (!meta) {
      throw new Error(`${name} has no .license.json sidecar. Delete the file or write the sidecar; a photo without an attribution on record cannot be filmed.`);
    }
    return { file, credit: creditLine(meta, src), fetched: false };
  }

  fs.mkdirSync(photosDir, { recursive: true });
  log(`searching free images for "${query}"`);
  const hit = await findFreeImage(query, { fetchImpl });
  if (hit) {
    try {
      await downloadTo(hit.url, file, fetchImpl);
      const record = writeLicenseSidecar(file, { ...hit, sourceUrl: hit.sourcePage, query });
      log(`photo: ${hit.source}, ${record.license}, by ${record.creator}`);
      return { file, credit: creditLine(record, src), fetched: true };
    } catch (e) {
      log(`the free image could not be kept (${e.message.split('\n')[0]})`);
      try { removeRetry(file, { force: true }); } catch { /* already gone */ }
    }
  } else {
    log('no free image was suitable');
  }

  const ok = await generate(query, file, { log });
  if (!ok) throw new Error(`${name} could not be found free or generated`);
  return { file, credit: creditLine(readLicenseSidecar(file), src), fetched: true };
}
