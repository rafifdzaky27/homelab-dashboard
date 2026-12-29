// Takes the README screenshots from the sample data and the neutral illustrations.
// Usage: node tools/screenshots.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const OUT = path.join(import.meta.dirname, '../docs/screenshots');
const LAPTOP = [1440, 900], TABLET = [1194, 834], PORTRAIT = [834, 1194], PHONE = [402, 874];
// name: [viewport, sample state, address, whole page]
const SHOTS = {
  'laptop-normal': [LAPTOP, 'normal', '', true],
  'laptop-warning': [LAPTOP, 'warning', ''],
  'laptop-internet-down': [LAPTOP, 'disconnected', ''],
  'laptop-rewind': [LAPTOP, 'rewind', ''],
  'laptop-stale': [LAPTOP, 'stale', ''],
  'laptop-detail': [LAPTOP, 'normal', '#app/jellyfin'],
  'laptop-activity': [LAPTOP, 'normal', '#activity'],
  'tablet-landscape': [TABLET, 'normal', ''],
  'tablet-portrait': [PORTRAIT, 'normal', ''],
  'phone-normal': [PHONE, 'normal', ''],
  'phone-machine-down': [PHONE, 'down', ''],
  'phone-detail': [PHONE, 'normal', '#machine/nuvio'],
  'phone-activity': [PHONE, 'normal', '#activity'],
};

fs.mkdirSync(OUT, { recursive: true });
const server = await serve(0, true), browser = await chromium.launch();
await Promise.all(Object.entries(SHOTS).map(async ([name, [[width, height], state, hash, fullPage]]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width > 1000 ? 1.5 : 2, reducedMotion: 'reduce' });
  await page.goto(`http://127.0.0.1:${server.address().port}/?state=${state}${hash}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const png = await page.screenshot({ fullPage: !!fullPage });
  const url = await page.evaluate(async (b64) => {
    const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
    return c.toDataURL('image/webp', 0.88);
  }, png.toString('base64'));
  fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
}));
await browser.close(); server.close();
