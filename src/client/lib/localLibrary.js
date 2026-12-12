/* ==========================================================================
   localLibrary.js  -  the phone's own book copies (standalone mode)
   --------------------------------------------------------------------------
   The hybrid model: the phone app keeps its own copies of books on the
   device (IndexedDB), so reading, editing, importing and exporting work
   anywhere with no server. When a desktop server is reachable the same
   UI switches back to server mode and the full engine unlocks; this
   library is the offline shelf, not a second engine. Nothing here runs
   build/check/shot — those need the desktop-class browser.
   ========================================================================== */
import { unzipBrowser, zipStoreBrowser, bytesToBase64, base64ToBytes } from './zipBrowser.js';

import sheetCss from '../../engine/sheet.css?raw';
const SIZE_CSS = import.meta.glob('../../engine/sizes/*.css', { query: '?raw', import: 'default', eager: true });
const THEME_CSS = import.meta.glob('../../engine/themes/*.css', { query: '?raw', import: 'default', eager: true });

const DB_NAME = 'proofpress-local';
const STORE = 'books';
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|svg)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'slug' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(mode) {
  const db = await openDb();
  return db.transaction(STORE, mode).objectStore(STORE);
}
const promisify = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function putRecord(rec) {
  const s = await store('readwrite');
  await promisify(s.put(rec));
}
export async function getLocalBook(slug) {
  if (typeof indexedDB === 'undefined') return null;
  const s = await store('readonly');
  return (await promisify(s.get(slug))) || null;
}
export async function deleteLocalBook(slug) {
  const s = await store('readwrite');
  await promisify(s.delete(slug));
}

/** Summaries in the shape App's book picker already understands. */
export async function listLocalBooks() {
  if (typeof indexedDB === 'undefined') return [];
  const s = await store('readonly');
  const all = await promisify(s.getAll());
  return all
    .map((r) => ({
      slug: r.slug,
      title: r.title || r.slug,
      interior: r.interior || `${r.slug}.html`,
      editions: r.editions || [],
      listed: r.listed || 0,
      parts: r.parts || [],
      images: Object.keys(r.blobs || {}).length,
      hasBookHtml: !!r.texts?.['book.html'],
      builtEditions: [],
      updatedAt: r.updatedAt || 0,
      exportedAt: r.manifest?.exportedAt || null,
    }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function summarize(cfg, slug) {
  const parts = Array.isArray(cfg?.parts) ? cfg.parts : [];
  return {
    title: cfg?.title || slug,
    editions: cfg?.editions ? Object.keys(cfg.editions) : [],
    listed: parts.reduce((n, p) => n + (Array.isArray(p.blocks) ? p.blocks.length : 0), 0),
    parts,
  };
}

/** Import a .proofpress.zip File/Blob into the on-device library. */
export async function importZipToLocal(file, { slug: wantedSlug } = {}) {
  if (typeof indexedDB === 'undefined') throw new Error('the offline library is not available in this browser');
  const entries = await unzipBrowser(file);
  const byName = new Map();
  for (const [k, v] of entries) byName.set(k.replace(/\\/g, '/'), v);
  for (const name of byName.keys()) {
    const parts = name.split('/').filter((s) => s && s !== '.');
    if (!parts.length || parts.includes('..') || /^[a-zA-Z]:/.test(name) || name.startsWith('/')) {
      throw new Error(`unsafe path in zip: ${name}`);
    }
  }
  const cfgText = byName.has('book.json') ? new TextDecoder().decode(byName.get('book.json')) : null;
  if (!cfgText) throw new Error('this zip has no book.json, so it is not a Proofpress project');
  let cfg;
  try { cfg = JSON.parse(cfgText); } catch { throw new Error('book.json in this zip does not parse'); }
  let manifest;
  try { manifest = JSON.parse(new TextDecoder().decode(byName.get('manifest.json'))); } catch { manifest = null; }
  const sourceSlug = manifest?.slug || null;
  const fromName = String(file?.name || '').replace(/\.proofpress\.zip$/i, '').replace(/\.zip$/i, '');
  const slug = String(wantedSlug || sourceSlug || fromName || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(slug) || slug.includes('..')) {
    throw new Error('could not determine a safe book slug for this zip');
  }
  const interiorSource = cfg.interior || (sourceSlug ? `${sourceSlug}.html` : `${slug}.html`);
  if (!byName.has(interiorSource)) throw new Error(`the zip has no interior page (${interiorSource})`);

  const ROOT_FILES = new Set(['book.json', 'book.html', 'storyboard.json', 'VOICE.md', 'blocks.md', 'manifest.json']);
  const texts = {};
  const blobs = {};
  const dec = new TextDecoder();
  for (const [name, bytes] of byName) {
    if (name === 'manifest.json') continue;
    const parts = name.split('/').filter(Boolean);
    const isRootText = parts.length === 1 && (ROOT_FILES.has(name) || /\.html$/i.test(name));
    const isImage = parts[0] === 'images' && IMAGE_EXT.test(name);
    if (!isRootText && !isImage) throw new Error(`unexpected file in project zip: ${name}`);
    if (isImage) {
      const ext = name.split('.').pop().toLowerCase();
      blobs[name] = `data:${MIME[ext] || 'application/octet-stream'};base64,${bytesToBase64(bytes)}`;
    } else {
      texts[name] = dec.decode(bytes);
    }
  }
  if (interiorSource !== `${slug}.html` && texts[interiorSource] != null) {
    texts[`${slug}.html`] = texts[interiorSource];
    delete texts[interiorSource];
    if (cfg.interior) {
      cfg = { ...cfg, interior: `${slug}.html` };
      texts['book.json'] = JSON.stringify(cfg, null, 2) + '\n';
    }
  }
  const existed = !!(await getLocalBook(slug));
  const rec = {
    slug,
    ...summarize(cfg, slug),
    interior: cfg.interior || `${slug}.html`,
    manifest,
    texts,
    blobs,
    updatedAt: Date.now(),
  };
  await putRecord(rec);
  return { slug, replaced: existed, files: Object.keys(texts).length + Object.keys(blobs).length, exportedAt: manifest?.exportedAt || null };
}

export async function getLocalFile(slug, name) {
  const rec = await getLocalBook(slug);
  if (!rec || rec.texts?.[name] == null) throw new Error(`${name} is not in the offline copy of ${slug}`);
  return rec.texts[name];
}

export async function saveLocalFile(slug, name, text) {
  const rec = await getLocalBook(slug);
  if (!rec) throw new Error(`no offline copy of ${slug}`);
  rec.texts[name] = text;
  rec.updatedAt = Date.now();
  if (name === 'book.json') {
    try { Object.assign(rec, summarize(JSON.parse(text), slug)); } catch { /* keep the last good summary */ }
  }
  await putRecord(rec);
}

/** Zip the on-device copy back up for transfer to another device. */
export async function exportLocalBook(slug) {
  const rec = await getLocalBook(slug);
  if (!rec) throw new Error(`no offline copy of ${slug}`);
  const files = [];
  const listed = [];
  for (const [name, text] of Object.entries(rec.texts)) { files.push({ name, data: text }); listed.push(name); }
  for (const [name, dataUrl] of Object.entries(rec.blobs || {})) {
    files.push({ name, data: base64ToBytes(String(dataUrl).split(',')[1] || '') });
    listed.push(name);
  }
  const manifest = { app: 'proofpress', format: 1, slug, exportedAt: new Date().toISOString(), files: listed };
  files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) + '\n' });
  return { blob: zipStoreBrowser(files), filename: `${slug}.proofpress.zip`, manifest };
}

/**
 * A blob URL for the built book that renders standalone: the engine
 * stylesheets the built page links are inlined (fonts fall back to system
 * fonts offline — the one accepted standalone compromise).
 */
export async function bookHtmlPreviewUrl(slug) {
  const rec = await getLocalBook(slug);
  if (!rec?.texts?.['book.html']) return null;
  let cfg = {};
  try { cfg = JSON.parse(rec.texts['book.json'] || '{}'); } catch { /* defaults below */ }
  const sizeCss = SIZE_CSS[`../../engine/sizes/${cfg.size || 'b5'}.css`] || SIZE_CSS['../../engine/sizes/b5.css'] || '';
  const themeCss = THEME_CSS[`../../engine/themes/${cfg.theme || 'studio'}.css`] || THEME_CSS['../../engine/themes/studio.css'] || '';
  const css = [sheetCss, sizeCss, themeCss].join('\n').replace(/@import[^;]+;/g, '');
  let html = rec.texts['book.html'];
  html = html.replace(/<link[^>]*stylesheet[^>]*>/gi, '');
  html = /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (m) => `${m}<style>${css}</style>`)
    : `<style>${css}</style>\n${html}`;
  return URL.createObjectURL(new Blob([html], { type: 'text/html' }));
}
