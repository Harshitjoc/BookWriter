#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = 'https://harshitjoc.github.io/BookWriter/';
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));
const meta = (html, name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.match(new RegExp(`<meta\\s+[^>]*name="${escaped}"[^>]*content="([^"]*)"`, 'i'))?.[1] || '';
};
const canonical = (html) =>
  html.match(/<link\s+[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1] || '';

const landing = read('landing/index.html');
const readme = read('README.md');
for (const image of [
  'landing/showcase-pages.webp',
  'landing/page-photo-and-diagram.webp',
  'landing/generated-pages.webp',
]) {
  assert.ok(readme.includes(`](${image})`), `README displays ${image}`);
  const bytes = fs.readFileSync(path.join(ROOT, image));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${image} has a RIFF header`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${image} is WebP data`);
}

assert.match(landing, /<html lang="en">/i, 'landing page declares its language');
assert.match(landing, /<title>[^<]{10,70}<\/title>/i, 'landing page has a descriptive title');
assert.ok(meta(landing, 'description').length >= 80, 'landing page has a useful meta description');
assert.equal(meta(landing, 'robots'), 'index,follow,max-image-preview:large');
assert.equal(canonical(landing), SITE_URL);
assert.match(landing, /property="og:title"/);
assert.match(landing, /property="og:description"/);
assert.match(landing, /property="og:image"/);
assert.match(landing, /name="twitter:card"/);
assert.match(landing, /<h1\b/i, 'landing page has a primary heading');
assert.equal((landing.match(/<h1\b/gi) || []).length, 1, 'landing page has one H1');
assert.match(landing, /prefers-reduced-motion:\s*reduce/);
assert.match(landing, /proofpress-mark\.svg/);

const ldJson = [...landing.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
assert.equal(ldJson.length, 1, 'landing page has one JSON-LD graph');
const structured = JSON.parse(ldJson[0][1]);
const graph = structured['@graph'];
assert.ok(graph.some((item) => item['@type'] === 'WebSite'));
const application = graph.find((item) => item['@type'] === 'SoftwareApplication');
assert.ok(application, 'software application schema is present');
assert.equal(application.softwareVersion, JSON.parse(read('package.json')).version);
assert.equal(application.codeRepository, 'https://github.com/Harshitjoc/BookWriter');
assert.equal(application.downloadUrl, 'https://github.com/Harshitjoc/BookWriter/releases/latest');
assert.equal(application.offers.price, '0');
assert.ok(!graph.some((item) => item['@type'] === 'FAQPage'), 'no unsupported FAQ rich-result markup');

const ids = new Set([...landing.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
for (const [, url] of landing.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
  if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(url)) continue;
  const [routeWithQuery, fragment] = url.split('#');
  if (!routeWithQuery && fragment) {
    assert.ok(ids.has(fragment), `internal section link #${fragment} has a target`);
    continue;
  }
  const route = decodeURIComponent((routeWithQuery || './').split('?')[0]);
  if (fragment) assert.ok(ids.has(fragment), `internal section link #${fragment} has a target`);
  if (route === './' || route === '') continue;
  let source;
  if (route.startsWith('images/')) source = `docs/${route}`;
  else if (route.startsWith('books/')) source = route;
  else if (route === 'proofpress-mark.svg' || route.endsWith('.webp')) source = `landing/${route}`;
  else assert.fail(`unexpected local site route: ${url}`);
  assert.ok(exists(source), `published page asset exists: ${url} -> ${source}`);
}

const robots = read('landing/robots.txt');
assert.match(robots, /^User-agent:\s+\*\s*$/m);
assert.match(robots, /^Allow:\s+\/\s*$/m);
assert.match(robots, new RegExp(`^Sitemap:\\s+${SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}sitemap\\.xml\\s*$`, 'm'));

const sitemap = read('landing/sitemap.xml');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.deepEqual(sitemapUrls, [
  SITE_URL,
  `${SITE_URL}books/showcase/book.html`,
  `${SITE_URL}books/life-is-not-fair/book.html`,
]);
assert.ok(!sitemap.includes('/books/starter/'), 'starter template is not in the sitemap');
for (const url of sitemapUrls.slice(1)) {
  const route = new URL(url).pathname.replace('/BookWriter/', '');
  assert.ok(exists(route), `sitemap URL resolves to a committed page: ${url}`);
}

const pagesWorkflow = read('.github/workflows/pages.yml');
for (const file of [
  'robots.txt',
  'sitemap.xml',
  'proofpress-mark.svg',
  'showcase-pages.webp',
  'page-photo-and-diagram.webp',
  'generated-pages.webp',
  'page-anatomy.webp',
]) {
  assert.ok(
    new RegExp(`cp [^\\n]*landing/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*_site/`)
      .test(pagesWorkflow),
    `Pages workflow publishes ${file}`,
  );
}

const samples = [
  {
    source: 'books/showcase/showcase.html',
    output: 'books/showcase/book.html',
    url: `${SITE_URL}books/showcase/book.html`,
  },
  {
    source: 'books/life-is-not-fair/life-is-not-fair.html',
    output: 'books/life-is-not-fair/book.html',
    url: `${SITE_URL}books/life-is-not-fair/book.html`,
  },
];
const descriptions = [meta(landing, 'description')];
for (const sample of samples) {
  let sampleDescription = '';
  for (const file of [sample.source, sample.output]) {
    const html = read(file);
    assert.equal(canonical(html), sample.url, `${file} has its own canonical URL`);
    const description = meta(html, 'description');
    assert.ok(description.length >= 60, `${file} has a useful description`);
    if (sampleDescription) assert.equal(description, sampleDescription, `${file} metadata matches its source/output pair`);
    sampleDescription = description;
    assert.match(html, /property="og:title"/, `${file} has Open Graph title`);
    assert.match(html, /name="twitter:card"/, `${file} has X/Twitter card metadata`);
  }
  descriptions.push(sampleDescription);
}
assert.equal(new Set(descriptions).size, descriptions.length, 'descriptions are unique');
assert.equal(meta(read('books/starter/starter.html'), 'robots'), 'noindex,follow');
assert.equal(meta(read('books/starter/book.html'), 'robots'), 'noindex,follow');

console.log('SEO metadata, structured data, crawl files, and published links are valid.');
