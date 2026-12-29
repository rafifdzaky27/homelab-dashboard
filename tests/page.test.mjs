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
  await page.goto(`${base}/${state ? `?state=${state}` : ''}${hash}`);
  if (state !== 'loading') await page.waitForSelector('#handle, .header .stale, .day');
  return page;
}
const status = (page) => page.textContent('.header .status');

describe('every state fits every width', { concurrency: 6 }, () => {
  const VIEWS = ['normal', 'warning', 'down', 'disconnected', 'stale', 'many', 'partial', 'rewind', 'loading'];
  const WIDTHS = [320, 360, 402, 560, 699, 700, 834, 1023, 1024, 1194, 1319, 1320, 1440, 1920, 2560];
  for (const state of VIEWS) test(state, async () => {
    const page = await open(state), found = [];
    for (const hash of state === 'loading' ? [''] : ['', '#activity', '#machine/arr', '#app/jellyfin']) {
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
          for (const card of document.querySelectorAll('.card, .app.glass, .problem-card, dialog[open]')) {
            const c = card.getBoundingClientRect();
            for (const e of card.querySelectorAll('.number, .label, h3, .name, .sentence, .button')) {
              const r = e.getBoundingClientRect();
              if (r.width && (r.right > c.right + 1 || r.left < c.left - 1)) out.push(`"${e.textContent.trim().slice(0, 30)}" leaves ${card.dataset.key ?? card.className}`);
            }
          }
          // Status, age and summary share one row and must not overlap.
          const [a, b] = ['.status-row', '.header .summary'].map((q) => document.querySelector(q)?.getBoundingClientRect());
          if (a && b) {
            const last = Math.max(...[...document.querySelectorAll('.status-row > *')].map((e) => e.getBoundingClientRect().right));
            if (last > b.left + 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1) out.push('status overlaps summary');
          }
          // The navigation floats over the header and the text must not run under it.
          const nav = document.querySelector('#navigation').getBoundingClientRect();
          if (innerWidth >= 1024) for (const e of document.querySelectorAll('.header .status, .header .updated, .header .summary li')) {
            const r = e.getBoundingClientRect();
            if (r.width && r.right > nav.left && r.left < nav.right && r.bottom > nav.top && r.top < nav.bottom) out.push(`"${e.textContent.trim().slice(0, 30)}" is under the navigation`);
          }
          // Problem cards have a fixed height.
          for (const e of document.querySelectorAll('.problem-card')) if (e.scrollHeight > e.clientHeight + 1) out.push(`problem card ${e.dataset.key} is cut off`);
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
    const now = await page.textContent('[data-key="server"]');
    const box = await page.locator('#handle').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - 300, y, { steps: 8 }); await page.waitForTimeout(100);
    assert.match(await page.textContent('.clock-pill'), /\d\d:\d\d/);
    await page.mouse.up();
    assert.match(await page.textContent('#updated'), /^As it was/);
    assert.notEqual(await page.textContent('[data-key="server"]'), now);
    await page.click('#back');
    assert.match(await page.textContent('#updated'), /^Updated/);
    assert.equal(await page.textContent('[data-key="server"]'), now);
    await page.close();
  });

  test('works from the keyboard', async () => {
    const page = await open('normal');
    await page.focus('#handle');
    const value = () => page.getAttribute('#handle', 'aria-valuenow').then(Number);
    await page.keyboard.press('ArrowLeft'); assert.equal(await value(), -5);
    await page.keyboard.press('PageDown'); assert.equal(await value(), -65);
    await page.keyboard.press('ArrowRight'); assert.equal(await value(), -60);
    await page.keyboard.press('Home'); assert.equal(await value(), -1440);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'handle');
    await page.keyboard.press('Escape'); assert.equal(await value(), 0);
    await page.close();
  });

  test('a past event is shown at its own time', async () => {
    const page = await open('rewind');
    await page.waitForFunction(() => document.querySelector('[data-key="server"]').textContent.includes('CPU'));
    assert.match(await status(page), /1 machine down/);
    assert.match(await page.textContent('[data-key="infra"]'), /5 of 6 normal/);
    await page.close();
  });

  test('is absent while data is stale', async () => {
    const page = await open('stale');
    assert.equal(await page.locator('#handle').count(), 0);
    assert.match(await status(page), /Last data 6 min ago/);
    await page.close();
  });
});

describe('detail panel', { concurrency: 4 }, () => {
  test('Escape closes it and focus returns to the card', async () => {
    const page = await open('normal');
    await page.focus('a[href="#machine/nuvio"]'); await page.keyboard.press('Enter');
    await page.waitForSelector('dialog[open]');
    assert.match(await page.textContent('dialog'), /RAM by container/);
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#machine/nuvio');
    assert.equal(new URL(page.url()).hash, '');
    await page.close();
  });

  test('memory and disks are shown in MB, GB or TB next to the percentage', async () => {
    const page = await open('normal');
    const text = async (id) => { await page.evaluate((h) => { location.hash = h; }, `machine/${id}`); await page.waitForSelector(`dialog[open][data-content="machine/${id}"]`); return page.textContent('#detail-content'); };
    const nuvio = await text('nuvio');
    assert.match(nuvio, /CPU2 cores8%/); assert.match(nuvio, /RAM2\.2 of 3\.8 GB59%/); assert.match(nuvio, /Disk29\.8 of 62 GB48%/); assert.match(nuvio, /817 MB21%/);
    assert.match(await text('server'), /SSD184 of 348 GB53%/);
    assert.match(await text('mybook'), /Used2\.8 of 3\.6 TB78%/);
    await page.close();
  });

  test('browser back closes it, an address opens it, an unknown id is ignored', async () => {
    const page = await open('normal');
    await page.click('a[href="#machine/claude"]'); await page.waitForSelector('dialog[open]');
    await page.goBack(); await page.waitForTimeout(100);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.close();
    const direct = await open('normal', LAPTOP, { hash: '#app/jellyfin' });
    assert.match(await direct.textContent('dialog[open]'), /Response time/);
    await direct.close();
    const unknown = await open('normal', LAPTOP, { hash: '#machine/nobody' });
    assert.equal(await unknown.locator('dialog[open]').count(), 0);
    await unknown.close();
  });

  test('every machine, device and checked app has a detail', async () => {
    const page = await open('normal');
    const links = await page.$$eval('main a[href^="#machine/"], main a[href^="#app/"]', (a) => a.map((e) => e.getAttribute('href')));
    assert.ok(links.length > 20);
    for (const link of links) {
      await page.evaluate((h) => { location.hash = h; }, link);
      await page.waitForSelector(`dialog[open][data-content="${link.slice(1)}"]`);
      assert.doesNotMatch(await page.textContent('dialog'), /undefined|NaN|null/, link);
    }
    assert.deepEqual(page.trouble, []);
    await page.close();
  });

  test('the sheet on a phone closes by dragging it down', async () => {
    const page = await open('normal', PHONE);
    await page.click('a[href="#machine/nuvio"]'); await page.waitForSelector('dialog[open]');
    // The sheet slides in; measured any earlier, the grabber is not where the mouse will press.
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    const box = await page.locator('#grabber').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 6 }); await page.mouse.up();
    await page.waitForSelector('dialog[open]', { state: 'detached', timeout: 5000 });
    await page.close();
  });
});

describe('data', { concurrency: 4 }, () => {
  const json = async (state) => (await fetch(`${base}/samples/${state}/data.json`)).json();
  // Without ?state the page reads data.json like it does on the server.
  const live = (answer) => async (page) => {
    await page.route('**/data.json', (r) => answer(r));
    await page.route('**/history.json', (r) => r.fulfill({ status: 404, body: '' }));
  };
  const at = (data, now) => ({ ...data, updated_at: new Date(now).toISOString() });
  const reply = (r, data) => r.fulfill({ contentType: 'application/json', headers: { date: new Date().toUTCString() }, body: JSON.stringify(data) });

  test('a refresh changes the numbers in place and keeps scroll and focus', async () => {
    const sample = await json('normal'); let n = 0;
    const page = await open('', LAPTOP, { prepare: live((r) => {
      const d = at(structuredClone(sample), Date.now()); if (n++) d.devices.find((x) => x.id === 'server').cpu = 77; return reply(r, d);
    }) });
    await page.evaluate(() => { scrollTo(0, 400); window.card = document.querySelector('[data-key="server"]'); document.querySelector('a[href="#machine/nuvio"]').focus({ preventScroll: true }); });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => document.querySelector('[data-key="server"]').textContent.includes('77%'));
    assert.deepEqual(await page.evaluate(() => [scrollY, window.card === document.querySelector('[data-key="server"]'), document.activeElement.getAttribute('href')]), [400, true, '#machine/nuvio']);
    await page.close();
  });

  test('data that stops being written is called old, never normal', async () => {
    const sample = await json('normal');
    const page = await open('', LAPTOP, { prepare: live((r) => reply(r, at(sample, Date.now() - 200e3))) });
    assert.match(await status(page), /Last data 3 min ago/);
    assert.equal(await page.locator('.badge.normal').count(), 0);
    await page.close();
  });

  test('a wrong clock on the device does not make fresh data look old', async () => {
    const sample = await json('normal');
    const page = await open('', LAPTOP, { prepare: async (p) => {
      await p.addInitScript(() => { const real = Date.now; Date.now = () => real() + 3600e3; });
      await live((r) => reply(r, at(sample, Date.now())))(p);
    } });
    assert.match(await status(page), /All normal/);
    await page.close();
  });

  test('when the server cannot be reached the page keeps waiting and invents nothing', async () => {
    const page = await browser.newPage({ viewport: LAPTOP });
    await live((r) => r.abort())(page); await page.goto(base); await page.waitForTimeout(300);
    assert.match(await status(page), /Loading data/);
    assert.doesNotMatch(await page.textContent('main'), /\d%/);
    await page.close();
  });

  test('missing values are shown as missing', async () => {
    const page = await open('partial');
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
      await page.goto(base); await page.waitForSelector('[data-key="laptop"]');
      const text = await page.textContent('main');
      assert.doesNotMatch(text, /undefined|NaN|null/, `${viewport.width}`);
      assert.match(await page.textContent('[data-key="laptop"]'), /Unknown/);
      await page.close();
    }
  });

  test('server RAM at 80% is not a problem and offline devices do not count', async () => {
    const page = await open('normal');
    assert.match(await status(page), /All normal/);
    assert.match(await page.textContent('.summary'), /80%/);
    assert.equal(await page.locator('main .warning, main .down').count(), 0);
    await page.close();
  });
});

test('an installed page opens from the device and updates itself for the next visit', { timeout: 30000 }, async (t) => {
  const sample = await (await fetch(`${base}/samples/normal/data.json`)).json();
  const site = { version: 'aaa', seen: [], delay: 0, data: () => JSON.stringify({ ...sample, updated_at: new Date().toISOString() }) };
  const own = await serve(0, true, site), address = `http://127.0.0.1:${own.address().port}/`;
  const context = await browser.newContext({ viewport: LAPTOP }), page = await context.newPage();
  t.after(async () => { await context.close(); own.closeAllConnections(); own.close(); });
  const cached = (part) => page.waitForFunction(async (x) => (await (await caches.match('/'))?.text())?.includes(x), part);
  await page.goto(address); await cached('v-aaa');
  await page.reload(); await page.waitForSelector('#handle');

  // From here on the server takes three seconds for the page and for the numbers.
  site.delay = 3000; site.version = 'bbb'; site.seen.length = 0;
  const start = Date.now();
  await page.goto('about:blank'); await page.goto(address);
  await page.waitForSelector('.header .stale');
  assert.ok(Date.now() - start < 1500, 'the page waited for the server');
  assert.match(await status(page), /Last data/, 'remembered numbers are called old');
  assert.equal(site.seen.filter((p) => /\.(js|css|woff2)$/.test(p) && p.startsWith('/v-')).length, 0);
  await page.waitForSelector('#handle');
  assert.match(await status(page), /All normal/);

  await cached('v-bbb'); site.delay = 0;
  await page.reload(); await page.waitForSelector('#handle');
  assert.match(await page.getAttribute('script[src]', 'src'), /^v-bbb/);
  await page.waitForFunction(async () => (await (await caches.open('homelab')).keys()).every((r) => !r.url.includes('v-aaa')));
});

test('apps open in one tap and touch targets are large enough', async () => {
  const page = await open('normal', PHONE, { hasTouch: true });
  assert.equal(await page.getAttribute('[data-key="jellyfin"] .open', 'target'), '_blank');
  const small = await page.$$eval('main a, main button, nav a, #handle', (all) => all.map((e) => {
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after');
    return [e.getAttribute('href') ?? e.id, Math.max(r.width, parseFloat(a.width) || 0), Math.max(r.height, parseFloat(a.height) || 0)];
  }).filter(([, w, h]) => w < 44 || h < 24));
  assert.deepEqual(small, []);
  await page.close();
});

test('reduced motion turns animation off', async () => {
  const page = await open('normal', LAPTOP, { reducedMotion: 'reduce' });
  await page.click('a[href="#machine/nuvio"]'); await page.waitForSelector('dialog[open]');
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).map((a) => `${a.animationName ?? a.transitionProperty} ${a.effect.target?.className} ${a.effect.pseudoElement}`));
  assert.deepEqual(running, []);
  await page.close();
});
