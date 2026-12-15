#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_PATH = '/BookWriter';
const PAGE_ASSETS = new Set([
  'proofpress-mark.svg',
  'showcase-pages.webp',
  'page-photo-and-diagram.webp',
  'generated-pages.webp',
  'page-anatomy.webp',
]);
const MIME_TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function sourcePath(pathname) {
  if (pathname === `${BASE_PATH}/` || pathname === BASE_PATH) return 'landing/index.html';
  if (pathname.startsWith(`${BASE_PATH}/books/`) || pathname.startsWith(`${BASE_PATH}/src/engine/`)) {
    return pathname.slice(BASE_PATH.length + 1);
  }
  if (pathname.startsWith(`${BASE_PATH}/images/`)) {
    return `docs/${pathname.slice(BASE_PATH.length + 1)}`;
  }
  const asset = pathname.slice(BASE_PATH.length + 1);
  if (PAGE_ASSETS.has(asset)) return `landing/${asset}`;
  return '';
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  const source = sourcePath(decodeURIComponent(pathname));
  if (!source) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  try {
    const body = await fs.readFile(path.join(ROOT, source));
    res.writeHead(200, {
      'Content-Type': `${MIME_TYPES[path.extname(source)] || 'application/octet-stream'}; charset=utf-8`,
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address === 'object');
const origin = `http://127.0.0.1:${address.port}${BASE_PATH}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

try {
  await page.goto(origin, { waitUntil: 'networkidle' });
  assert.equal(await page.title(), 'Proofpress — Open-source book publishing, one page at a time');
  assert.equal(await page.locator('h1').count(), 1);
  assert.ok(await page.getByRole('navigation', { name: 'Main navigation' }).isVisible());

  for (const image of await page.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate((element) => element.decode());
  }
  const imageContent = await page.locator('img[src$=".webp"]').evaluateAll((images) =>
    images.map((image) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] > 0) opaque++;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
      }
      return { src: image.getAttribute('src'), opaque, colors: colors.size };
    }),
  );
  assert.ok(imageContent.length > 0);
  for (const image of imageContent) {
    assert.ok(image.opaque > 0, `${image.src} contains visible pixels`);
    assert.ok(image.colors > 1, `${image.src} contains image detail`);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  if (process.env.PROOFPRESS_SCREENSHOT_DIR) {
    await fs.mkdir(process.env.PROOFPRESS_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(process.env.PROOFPRESS_SCREENSHOT_DIR, 'landing-desktop.png'),
      fullPage: true,
    });
  }
  const desktop = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    brokenImages: [...document.images].filter((image) => image.complete && image.naturalWidth === 0)
      .map((image) => image.currentSrc),
    missingAlt: [...document.images].filter((image) => !image.hasAttribute('alt')).length,
    hero: document.querySelector('.hero-art').getBoundingClientRect().toJSON(),
  }));
  assert.ok(desktop.document <= desktop.viewport, 'desktop page has no horizontal overflow');
  assert.deepEqual(desktop.brokenImages, []);
  assert.equal(desktop.missingAlt, 0);
  assert.ok(desktop.hero.width > 350);

  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').textContent(), 'Skip to content');
  await page.getByRole('link', { name: 'Read the real showcase book' }).click();
  await page.waitForURL(/\/books\/showcase\/book\.html$/);
  assert.equal(await page.title(), 'The Showcase');
  assert.equal(await page.locator('.sheet.bb').count(), 10);

  await page.goto(origin, { waitUntil: 'networkidle' });
  for (const image of await page.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate((element) => element.decode());
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      brokenImages: [...document.images].filter((image) => !image.complete || image.naturalWidth === 0).length,
    }));
    assert.ok(layout.document <= layout.viewport, `page has no horizontal overflow at ${width}px`);
    assert.equal(layout.brokenImages, 0, `all images load at ${width}px`);
  }

  if (process.env.PROOFPRESS_SCREENSHOT_DIR) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(process.env.PROOFPRESS_SCREENSHOT_DIR, 'landing-mobile.png'),
      fullPage: true,
    });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reducedAnimation = await page.locator('.hero-art').evaluate((element) => getComputedStyle(element).animationDuration);
  assert.ok(Number.parseFloat(reducedAnimation) <= 0.00001, 'hero animation is effectively disabled for reduced motion');

  assert.deepEqual(errors, [], 'browser has no JavaScript or console errors');
  console.log('Landing page renders and navigates without overflow at desktop, tablet and mobile widths.');
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
