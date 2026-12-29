// Drives the page in a real browser with the sample data. Run: npm test
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../tools/serve.mjs';

const LAPTOP = { width: 1440, height: 900 }, PHONE = { width: 402, height: 874 };
let browser, server, base;
before(async () => { server = await serve(0, true); base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch(); });
after(async () => { await browser.close(); server.close(); });

async function open(state, viewport = LAPTOP, { hash = '', prepare, ...options } = {}) {
  const page = await browser.newPage({ viewport, ...options });
  page.trouble = [];
  page.on('console', (m) => { if (m.type() === 'error') page.trouble.push(m.text()); });
  page.on('pageerror', (e) => page.trouble.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) page.trouble.push(`external: ${r.url()}`); });
  await prepare?.(page);
  await page.goto(`${base}/${state ? `?keadaan=${state}` : ''}${hash}`);
  if (state !== 'memuat') await page.waitForSelector('#gagang, .kepala .basi, .hari');
  return page;
}
const status = (page) => page.textContent('.kepala .status');

describe('every state fits every width', { concurrency: 6 }, () => {
  const VIEWS = ['normal', 'cek', 'mati', 'putus', 'basi', 'banyak', 'sebagian', 'mundur', 'memuat'];
  const WIDTHS = [320, 360, 402, 560, 699, 700, 834, 1023, 1024, 1194, 1319, 1320, 1440, 1920, 2560];
  for (const state of VIEWS) test(state, async () => {
    const page = await open(state), found = [];
    for (const hash of state === 'memuat' ? [''] : ['', '#aktivitas', '#mesin/arr', '#aplikasi/jellyfin']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const bad = await page.evaluate(async (w) => {
          // The page redraws in the frame after a resize.
          while (innerWidth !== w) await new Promise(requestAnimationFrame);
          for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
          const out = [];
          if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth} wide`);
          // Text must stay inside its card.
          for (const card of document.querySelectorAll('.kartu, .aplikasi.kaca, .kartu-masalah, dialog[open]')) {
            const c = card.getBoundingClientRect();
            for (const e of card.querySelectorAll('.angka, .label, h3, .nama, .kalimat, .tombol')) {
              const r = e.getBoundingClientRect();
              if (r.width && (r.right > c.right + 1 || r.left < c.left - 1)) out.push(`"${e.textContent.trim().slice(0, 30)}" leaves ${card.dataset.kunci ?? card.className}`);
            }
          }
          // Status, age and summary share one row and must not overlap.
          const [a, b] = ['.baris-status', '.kepala .ringkas'].map((q) => document.querySelector(q)?.getBoundingClientRect());
          if (a && b) {
            const last = Math.max(...[...document.querySelectorAll('.baris-status > *')].map((e) => e.getBoundingClientRect().right));
            if (last > b.left + 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1) out.push('status overlaps summary');
          }
          // The navigation floats over the header and the text must not run under it.
          const nav = document.querySelector('#navigasi').getBoundingClientRect();
          if (innerWidth >= 1024) for (const e of document.querySelectorAll('.kepala .status, .kepala .diperbarui, .kepala .ringkas li')) {
            const r = e.getBoundingClientRect();
            if (r.width && r.right > nav.left && r.left < nav.right && r.bottom > nav.top && r.top < nav.bottom) out.push(`"${e.textContent.trim().slice(0, 30)}" is under the navigation`);
          }
          // Problem cards have a fixed height.
          for (const e of document.querySelectorAll('.kartu-masalah')) if (e.scrollHeight > e.clientHeight + 1) out.push(`problem card ${e.dataset.kunci} is cut off`);
          return out;
        }, width);
        found.push(...bad.map((b) => `${hash || 'home'} at ${width}px: ${b}`));
      }
    }
    assert.deepEqual(found, []);
    assert.deepEqual(page.trouble, []);
    await page.close();
  });
});

describe('handle on the 24 hour line', { concurrency: 4 }, () => {
  test('dragging shows an earlier moment, the button returns to now', async () => {
    const page = await open('normal');
    const now = await page.textContent('[data-kunci="server"]');
    const box = await page.locator('#gagang').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - 300, y, { steps: 8 }); await page.waitForTimeout(100);
    assert.match(await page.textContent('.pil-jam'), /\d\d\.\d\d/);
    await page.mouse.up();
    assert.match(await page.textContent('#diperbarui'), /^Keadaan/);
    assert.notEqual(await page.textContent('[data-kunci="server"]'), now);
    await page.click('#kembali');
    assert.match(await page.textContent('#diperbarui'), /^Diperbarui/);
    assert.equal(await page.textContent('[data-kunci="server"]'), now);
    await page.close();
  });

  test('works from the keyboard', async () => {
    const page = await open('normal');
    await page.focus('#gagang');
    const value = () => page.getAttribute('#gagang', 'aria-valuenow').then(Number);
    await page.keyboard.press('ArrowLeft'); assert.equal(await value(), -5);
    await page.keyboard.press('PageDown'); assert.equal(await value(), -65);
    await page.keyboard.press('ArrowRight'); assert.equal(await value(), -60);
    await page.keyboard.press('Home'); assert.equal(await value(), -1440);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'gagang');
    await page.keyboard.press('Escape'); assert.equal(await value(), 0);
    await page.close();
  });

  test('a past event is shown at its own time', async () => {
    const page = await open('mundur');
    await page.waitForFunction(() => document.querySelector('[data-kunci="server"]').textContent.includes('CPU'));
    assert.match(await status(page), /1 mesin mati/);
    assert.match(await page.textContent('[data-kunci="infra"]'), /5 dari 6 normal/);
    await page.close();
  });

  test('is absent while data is stale', async () => {
    const page = await open('basi');
    assert.equal(await page.locator('#gagang').count(), 0);
    assert.match(await status(page), /Data terakhir 6 menit lalu/);
    await page.close();
  });
});

describe('detail panel', { concurrency: 4 }, () => {
  test('Escape closes it and focus returns to the card', async () => {
    const page = await open('normal');
    await page.focus('a[href="#mesin/nuvio"]'); await page.keyboard.press('Enter');
    await page.waitForSelector('dialog[open]');
    assert.match(await page.textContent('dialog'), /RAM per container/);
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#mesin/nuvio');
    assert.equal(new URL(page.url()).hash, '');
    await page.close();
  });

  test('memory and disks are shown in MB, GB or TB next to the percentage', async () => {
    const page = await open('normal');
    const text = async (id) => { await page.evaluate((h) => { location.hash = h; }, `mesin/${id}`); await page.waitForSelector(`dialog[open][data-isi="mesin/${id}"]`); return page.textContent('#isi-detail'); };
    const nuvio = await text('nuvio');
    assert.match(nuvio, /CPU2 core8%/); assert.match(nuvio, /RAM2,2 dari 3,8 GB59%/); assert.match(nuvio, /Disk29,8 dari 62 GB48%/); assert.match(nuvio, /817 MB21%/);
    assert.match(await text('server'), /SSD184 dari 348 GB53%/);
    assert.match(await text('mybook'), /Terisi2,8 dari 3,6 TB78%/);
    await page.close();
  });

  test('browser back closes it, an address opens it, an unknown id is ignored', async () => {
    const page = await open('normal');
    await page.click('a[href="#mesin/claude"]'); await page.waitForSelector('dialog[open]');
    await page.goBack(); await page.waitForTimeout(100);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.close();
    const direct = await open('normal', LAPTOP, { hash: '#aplikasi/jellyfin' });
    assert.match(await direct.textContent('dialog[open]'), /Waktu respons/);
    await direct.close();
    const unknown = await open('normal', LAPTOP, { hash: '#mesin/entah' });
    assert.equal(await unknown.locator('dialog[open]').count(), 0);
    await unknown.close();
  });

  test('every machine, device and checked app has a detail', async () => {
    const page = await open('normal');
    const links = await page.$$eval('main a[href^="#mesin/"], main a[href^="#aplikasi/"]', (a) => a.map((e) => e.getAttribute('href')));
    assert.ok(links.length > 20);
    for (const link of links) {
      await page.evaluate((h) => { location.hash = h; }, link);
      await page.waitForSelector(`dialog[open][data-isi="${link.slice(1)}"]`);
      assert.doesNotMatch(await page.textContent('dialog'), /undefined|NaN|null/, link);
    }
    assert.deepEqual(page.trouble, []);
    await page.close();
  });

  test('the sheet on a phone closes by dragging it down', async () => {
    const page = await open('normal', PHONE);
    await page.click('a[href="#mesin/nuvio"]'); await page.waitForSelector('dialog[open]');
    // The sheet slides in; measured any earlier, the grabber is not where the mouse will press.
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    const box = await page.locator('#pegangan').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 6 }); await page.mouse.up();
    await page.waitForSelector('dialog[open]', { state: 'detached', timeout: 5000 });
    await page.close();
  });
});

describe('data', { concurrency: 4 }, () => {
  const json = async (state) => (await fetch(`${base}/contoh/${state}/data.json`)).json();
  // Without ?keadaan the page reads data.json like it does on the server.
  const live = (answer) => async (page) => {
    await page.route('**/data.json', (r) => answer(r));
    await page.route('**/riwayat.json', (r) => r.fulfill({ status: 404, body: '' }));
  };
  const at = (data, now) => ({ ...data, updated_at: new Date(now).toISOString() });
  const reply = (r, data) => r.fulfill({ contentType: 'application/json', headers: { date: new Date().toUTCString() }, body: JSON.stringify(data) });

  test('a refresh changes the numbers in place and keeps scroll and focus', async () => {
    const sample = await json('normal'); let n = 0;
    const page = await open('', LAPTOP, { prepare: live((r) => {
      const d = at(structuredClone(sample), Date.now()); if (n++) d.devices.find((x) => x.id === 'server').cpu = 77; return reply(r, d);
    }) });
    await page.evaluate(() => { scrollTo(0, 400); window.card = document.querySelector('[data-kunci="server"]'); document.querySelector('a[href="#mesin/nuvio"]').focus({ preventScroll: true }); });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => document.querySelector('[data-kunci="server"]').textContent.includes('77%'));
    assert.deepEqual(await page.evaluate(() => [scrollY, window.card === document.querySelector('[data-kunci="server"]'), document.activeElement.getAttribute('href')]), [400, true, '#mesin/nuvio']);
    await page.close();
  });

  test('data that stops being written is called old, never normal', async () => {
    const sample = await json('normal');
    const page = await open('', LAPTOP, { prepare: live((r) => reply(r, at(sample, Date.now() - 200e3))) });
    assert.match(await status(page), /Data terakhir 3 menit lalu/);
    assert.equal(await page.locator('.lencana.normal').count(), 0);
    await page.close();
  });

  test('a wrong clock on the device does not make fresh data look old', async () => {
    const sample = await json('normal');
    const page = await open('', LAPTOP, { prepare: async (p) => {
      await p.addInitScript(() => { const real = Date.now; Date.now = () => real() + 3600e3; });
      await live((r) => reply(r, at(sample, Date.now())))(p);
    } });
    assert.match(await status(page), /Semua normal/);
    await page.close();
  });

  test('when the server cannot be reached the page keeps waiting and invents nothing', async () => {
    const page = await browser.newPage({ viewport: LAPTOP });
    await live((r) => r.abort())(page); await page.goto(base); await page.waitForTimeout(300);
    assert.match(await status(page), /Memuat data/);
    assert.doesNotMatch(await page.textContent('main'), /\d%/);
    await page.close();
  });

  test('missing values are shown as missing', async () => {
    const page = await open('sebagian');
    assert.doesNotMatch(await page.textContent('body'), /undefined|NaN|null/);
    await page.close();
  });

  test('a device that was never heard of is unknown on every screen size', async () => {
    const bare = await json('normal');
    for (const d of bare.devices.filter((x) => ['laptop', 'ipad', 'iphone'].includes(x.id))) for (const k of ['status', 'last_seen']) delete d[k];
    bare.tailscale = bare.tailscale.map(({ id, os }) => ({ id, os }));
    for (const viewport of [PHONE, { width: 834, height: 1194 }, { width: 1194, height: 834 }, LAPTOP]) {
      const page = await browser.newPage({ viewport });
      await live((r) => reply(r, at(bare, Date.now())))(page);
      await page.goto(base); await page.waitForSelector('[data-kunci="laptop"]');
      const text = await page.textContent('main');
      assert.doesNotMatch(text, /undefined|NaN|null/, `${viewport.width}`);
      assert.match(await page.textContent('[data-kunci="laptop"]'), /Tidak diketahui/);
      await page.close();
    }
  });

  test('server RAM at 80% is not a problem and offline devices do not count', async () => {
    const page = await open('normal');
    assert.match(await status(page), /Semua normal/);
    assert.match(await page.textContent('.ringkas'), /80%/);
    assert.equal(await page.locator('main .cek, main .mati').count(), 0);
    await page.close();
  });
});

test('apps open in one tap and touch targets are large enough', async () => {
  const page = await open('normal', PHONE, { hasTouch: true });
  assert.equal(await page.getAttribute('[data-kunci="jellyfin"] .buka', 'target'), '_blank');
  const small = await page.$$eval('main a, main button, nav a, #gagang', (all) => all.map((e) => {
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after');
    return [e.getAttribute('href') ?? e.id, Math.max(r.width, parseFloat(a.width) || 0), Math.max(r.height, parseFloat(a.height) || 0)];
  }).filter(([, w, h]) => w < 44 || h < 24));
  assert.deepEqual(small, []);
  await page.close();
});

test('reduced motion turns animation off', async () => {
  const page = await open('normal', LAPTOP, { reducedMotion: 'reduce' });
  await page.click('a[href="#mesin/nuvio"]'); await page.waitForSelector('dialog[open]');
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).map((a) => `${a.animationName ?? a.transitionProperty} ${a.effect.target?.className} ${a.effect.pseudoElement}`));
  assert.deepEqual(running, []);
  await page.close();
});
