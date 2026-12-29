import { patch } from './dom.js';
import { duration } from './format.js';
import { readData, pastView, currentView } from './view.js';
import { home } from './home.js';
import { activity } from './activity.js';
import { detail } from './detail.js';
import { layout } from './components.js';

const INTERVAL = 30e3, DAY_MINUTES = 1440;
const page = document.getElementById('page');
const content = document.getElementById('content');
const sheet = document.getElementById('detail');
const detailContent = document.getElementById('detail-content');

// ?state=down reads the sample data in samples/. The folder only exists in development.
const sample = new URLSearchParams(location.search).get('state')?.replace(/[^a-z]/g, '');
const ALIAS = { rewind: 'normal', loading: 'normal' };
const base = sample ? `samples/${ALIAS[sample] ?? sample}/` : '';

// deploy.sh puts a version in the address of the installed copy.
const installed = /\/v-[0-9a-f]+\//.test(import.meta.url);
const s = { data: null, remembered: false, history: null, position: null, drag: null, clockOffset: 0, day: undefined, stale: false };

const now = () => {
  if (sample && s.data) return s.data.now + (sample === 'stale' ? 6 * 60e3 + 5e3 : 12e3);
  return Date.now() + s.clockOffset;
};

async function read(file) {
  const r = await fetch(base + file, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  // Use the server's clock, so a device with a wrong clock does not report old data.
  const serverClock = Date.parse(r.headers.get('date') ?? '');
  if (serverClock) s.clockOffset = serverClock - Date.now();
  return r.json();
}

async function loadData() {
  if (sample === 'loading') return;
  try {
    s.data = readData(await read('data.json'));
    s.remembered = false;
  } catch (e) {
    // The last data stays on screen and turns stale by its own age.
    console.warn(e.message);
  }
  render();
}

/** The numbers of the last visit, shown as old ones until the server has answered. */
async function recallData() {
  const answer = await globalThis.caches?.match('/data.json');
  const raw = await answer?.json();
  if (!raw || s.data) return;
  s.data = readData(raw);
  s.remembered = true;
  render();
}

let historyPromise = null, historyTime = 0;
function loadHistory() {
  if (s.history && Date.now() - historyTime < 5 * 60e3) return;
  historyPromise ??= read('history.json').then((r) => { s.history = r; historyTime = Date.now(); }, (e) => console.warn(e.message))
    .finally(() => { historyPromise = null; render(); });
}

function route() {
  const [kind, id] = location.hash.slice(1).split('/');
  if (kind === 'activity') return { page: 'activity' };
  return { page: 'home', detail: (kind === 'machine' || kind === 'app') && id ? { kind, id: decodeURIComponent(id) } : null };
}

function buildView() {
  if (!s.data) return { loading: true, now: Date.now() + s.clockOffset, status: { level: 'loading', icon: 'loader-circle', sentence: 'Loading data', sub: 'Fetching the latest numbers' }, rewind: null };
  const t = now();
  s.stale = s.remembered || t - s.data.now > (s.data.stale_after_s ?? 120) * 1000;
  if (s.stale) s.position = null;
  return s.position === null ? currentView(s.data, t, s.stale) : pastView(s.data, s.history, s.position, t);
}

let view;
function render() {
  const r = route(), L = layout();
  view = buildView();
  if (r.page === 'activity' && s.position !== null) { s.position = null; view = buildView(); }
  const style = getComputedStyle(content);
  const width = Math.floor(content.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
  page.dataset.page = r.page;
  page.dataset.state = view.loading ? 'loading' : view.stale ? 'stale' : view.rewind ? 'rewind' : 'fresh';
  content.setAttribute('aria-busy', String(!!view.loading));
  patch(content, r.page === 'activity' ? activity(view, width, s.day) : home(view, width, s.drag));
  for (const a of document.querySelectorAll('#navigation a')) {
    if (a.dataset.target === r.page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = r.page === 'activity' ? 'Activity · Homelab' : view.loading || view.status.level === 'normal' ? 'Homelab' : `${view.status.sentence} · Homelab`;
  renderDetail(r.detail, L);
}

/* ---------- detail panel ---------- */

let origin = null, openedHere = false;
function renderDetail(d, L) {
  document.querySelectorAll('.selected').forEach((e) => e.classList.remove('selected'));
  if (!d || view.loading) { if (sheet.open) closeSheet(); return; }
  if (d.kind === 'app') loadHistory();
  const width = L === 'phone' ? Math.min(innerWidth, 700) - 32 : L === 'portrait' ? Math.floor((innerWidth - 48 - 46) / 2) : 392;
  const html = detail(d.kind, d.id, view, s.history, width);
  if (!html) { history.replaceState(null, '', location.pathname + location.search); if (sheet.open) closeSheet(); return; }
  const key = `${d.kind}/${d.id}`, isNew = sheet.dataset.content !== key;
  sheet.dataset.content = key;
  patch(detailContent, html);
  if (!sheet.open) { sheet.showModal(); }
  if (isNew) detailContent.scrollTop = 0;
  const source = content.querySelector(`[href="#${key}"]`);
  source?.closest('.app, .card:not(.machine-list)')?.classList.add('selected');
}

function closeSheet() {
  delete sheet.dataset.content;
  sheet.close();
  // The card may have been redrawn while the panel was open, so look it up again.
  if (origin) content.querySelector(`[href="${origin}"]`)?.focus({ preventScroll: true });
  origin = null;
}

function closeDetail() {
  if (openedHere) { openedHere = false; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); render(); }
}

sheet.addEventListener('cancel', (e) => { e.preventDefault(); closeDetail(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('#close')) closeDetail(); });

// Drag the grabber down to close the sheet.
detailContent.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#grabber') || layout() === 'laptop' || layout() === 'landscape') return;
  const y0 = e.clientY, grip = e.target.closest('#grabber');
  let distance = 0;
  grip.setPointerCapture(e.pointerId);
  const move = (g) => { distance = Math.max(0, g.clientY - y0); sheet.style.translate = `0 ${distance}px`; };
  const release = () => {
    grip.removeEventListener('pointermove', move);
    sheet.style.translate = '';
    if (distance > 90) closeDetail();
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', release, { once: true });
  grip.addEventListener('pointercancel', release, { once: true });
});

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (a) {
    e.preventDefault();
    const h = a.getAttribute('href'), present = !!route().detail, toDetail = /^#(machine|app)\//.test(h);
    if (toDetail && !present) { origin = h; openedHere = true; }
    if (toDetail && present) history.replaceState(null, '', h); else history.pushState(null, '', h === '#' ? location.pathname + location.search : h);
    render();
    if (!toDetail) scrollTo(0, 0);
    return;
  }
  const day = e.target.closest('[data-day]');
  if (day) { s.day = day.getAttribute('aria-expanded') === 'true' ? null : Number(day.dataset.day); render(); }
  if (e.target.closest('#back')) { moveTo(null); document.getElementById('handle')?.focus({ preventScroll: true }); }
});
addEventListener('popstate', () => { openedHere = false; render(); });

/* ---------- handle on the 24 hour line ---------- */

function moveTo(t) {
  if (t !== null) {
    loadHistory();
    const end = now();
    t = Math.round(t / 60e3) * 60e3;
    t = t >= end - 60e3 ? null : Math.max(t, end - DAY_MINUTES * 60e3);
  }
  s.position = t;
  render();
}

function timeAt(clientX) {
  const line = document.getElementById('line').getBoundingClientRect();
  return now() - DAY_MINUTES * 60e3 * (1 - (clientX - line.left - 1) / (line.width - 12));
}

let pending = 0;
content.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('#handle');
  if (!g || e.button) return;
  e.preventDefault();
  g.focus({ preventScroll: true });
  g.setPointerCapture(e.pointerId);
  const center = g.getBoundingClientRect(), dx = e.clientX - (center.left + center.width / 2);
  const line = document.getElementById('line');
  s.drag = { w: line.clientWidth, h: line.clientHeight, label: !!line.querySelector('text'), problems: s.position === null ? view.problems : [] };
  let x = e.clientX;
  const move = (p) => { x = p.clientX; pending ||= requestAnimationFrame(() => { pending = 0; if (s.drag) moveTo(timeAt(x - dx)); }); };
  const release = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', release); removeEventListener('pointercancel', release);
    s.drag = null;
    render();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', release); addEventListener('pointercancel', release);
});
content.addEventListener('click', (e) => {
  if (!e.target.closest('#line') || e.target.closest('#handle, a') || view.loading || view.stale) return;
  moveTo(timeAt(e.clientX));
});
content.addEventListener('keydown', (e) => {
  if (!e.target.closest('#handle')) return;
  const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -60, PageUp: 60 }[e.key];
  if (step) moveTo((s.position ?? now()) + step * 60e3);
  else if (e.key === 'Home') moveTo(now() - DAY_MINUTES * 60e3);
  else if (e.key === 'End' || (e.key === 'Escape' && s.position !== null)) moveTo(null);
  else return;
  e.preventDefault();
});

/* ---------- start ---------- */

// Keeps the page from shifting when the panel hides a scrollbar that takes up space.
document.documentElement.classList.toggle('classic-scrollbar', innerWidth > document.documentElement.clientWidth);
if (sample === 'rewind') { s.position = Date.parse('2026-12-28T12:18:00+07:00'); loadHistory(); }
render();
if (installed) recallData().catch(() => {});
loadData();
setInterval(() => { if (!document.hidden) loadData(); }, INTERVAL);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadData(); });
// Only the age text changes every second; everything else waits for new data.
setInterval(() => {
  if (!s.data || document.hidden || sample) return;
  const age = now() - s.data.now, stale = s.remembered || age > (s.data.stale_after_s ?? 120) * 1000;
  if (stale !== s.stale) render();
  else if (!stale && s.position === null && route().page === 'home') document.getElementById('updated').textContent = `Updated ${duration(age)} ago`;
}, 1000);
let resizeFrame = 0;
addEventListener('resize', () => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(render); });
if (installed) navigator.serviceWorker?.register('/sw.js').catch((e) => console.warn(e.message));
