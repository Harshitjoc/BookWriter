/* ==========================================================================
   test/zip-browser.test.mjs  -  the on-device (standalone) zip reader/writer
   --------------------------------------------------------------------------
   The phone library imports/exports project zips in the page, with no
   server. This suite proves the browser zip round-trips what our own
   server writes (store-only), and reads a deflated entry like the ones
   phone file managers produce.
   ========================================================================== */
import { deflateRawSync, crc32 as zlibCrc32 } from 'node:zlib';
import { group, ok, report } from './harness.mjs';
import { zipStoreBrowser, unzipBrowser, bytesToBase64, base64ToBytes } from '../src/client/lib/zipBrowser.js';
import { zipStore, unzipStore } from '../src/engine/tools/lib/zip.mjs';

const enc = new TextEncoder();
const dec = new TextDecoder();

group('store round-trip');
{
  const blob = zipStoreBrowser([
    { name: 'book.json', data: '{"title":"Round Trip"}' },
    { name: 'images/dish.jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) },
  ]);
  const out = await unzipBrowser(blob);
  ok('names survive', out.has('book.json') && out.has('images/dish.jpg'));
  ok('text survives byte for byte', dec.decode(out.get('book.json')) === '{"title":"Round Trip"}');
  ok('binary survives byte for byte', out.get('images/dish.jpg').join(',') === '255,216,255,224,1,2,3');
}

group('reads what the server writes');
{
  const serverZip = zipStore([{ name: 'manifest.json', data: '{"app":"proofpress"}' }]);
  const out = await unzipBrowser(serverZip);
  ok('a server store-zip reads in the page', dec.decode(out.get('manifest.json')) === '{"app":"proofpress"}');
  const back = unzipStore(Buffer.from(await zipStoreBrowser([{ name: 'a.txt', data: 'hi' }]).arrayBuffer()));
  ok('and the server reads the page zip back', back.get('a.txt').toString('utf8') === 'hi');
}

group('deflated entries (phone file-manager zips)');
{
  const payload = enc.encode('a deflated page '.repeat(40));
  const comp = deflateRawSync(payload);
  const name = enc.encode('page.html');
  const crc = zlibCrc32(payload) >>> 0;
  const u16 = (n) => Buffer.from([n & 0xff, (n >>> 8) & 0xff]);
  const u32 = (n) => Buffer.from([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
  const local = Buffer.concat([
    u32(0x04034b50), u16(20), u16(0), u16(8), u16(0), u16(0),
    u32(crc), u32(comp.length), u32(payload.length), u16(name.length), u16(0), name, comp,
  ]);
  const central = Buffer.concat([
    u32(0x02014b50), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0),
    u32(crc), u32(comp.length), u32(payload.length), u16(name.length), u16(0), u16(0),
    u16(0), u16(0), u32(0), u32(0), name,
  ]);
  const eocd = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length), u16(0),
  ]);
  const out = await unzipBrowser(Buffer.concat([local, central, eocd]));
  ok('a deflate entry inflates back to the original bytes',
    dec.decode(out.get('page.html')) === dec.decode(payload));
}

group('base64 helpers');
{
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
  ok('bytes round-trip', base64ToBytes(bytesToBase64(bytes)).join(',') === bytes.join(','));
}

report('zip-browser');
