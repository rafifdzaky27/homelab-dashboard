import { tempel } from './dom.js';
import { lama } from './format.js';
import { bacaData, tampilanMundur, tampilanSekarang } from './tampilan.js';
import { beranda } from './beranda.js';
import { aktivitas } from './aktivitas.js';
import { detail } from './detail.js';
import { layar } from './komponen.js';

const JEDA = 30e3, SEHARI = 1440;
const halaman = document.getElementById('halaman');
const isi = document.getElementById('isi');
const lembar = document.getElementById('detail');
const isiDetail = document.getElementById('isi-detail');

// ?keadaan=mati reads the sample data in contoh/. The folder only exists in development.
const contoh = new URLSearchParams(location.search).get('keadaan')?.replace(/[^a-z]/g, '');
const ALIAS = { mundur: 'normal', memuat: 'normal' };
const dasar = contoh ? `contoh/${ALIAS[contoh] ?? contoh}/` : '';

const s = { data: null, riwayat: null, posisi: null, geser: null, selisih: 0, hari: undefined, basi: false };

const kini = () => {
  if (contoh && s.data) return s.data.kini + (contoh === 'basi' ? 6 * 60e3 + 5e3 : 12e3);
  return Date.now() + s.selisih;
};

async function ambil(berkas) {
  const r = await fetch(dasar + berkas, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${berkas}: ${r.status}`);
  // Use the server's clock, so a device with a wrong clock does not report old data.
  const jamServer = Date.parse(r.headers.get('date') ?? '');
  if (jamServer) s.selisih = jamServer - Date.now();
  return r.json();
}

async function muatData() {
  if (contoh === 'memuat') return;
  try {
    s.data = bacaData(await ambil('data.json'));
  } catch (e) {
    // The last data stays on screen and turns stale by its own age.
    console.warn(e.message);
  }
  gambar();
}

let janjiRiwayat = null, waktuRiwayat = 0;
function muatRiwayat() {
  if (s.riwayat && Date.now() - waktuRiwayat < 5 * 60e3) return;
  janjiRiwayat ??= ambil('riwayat.json').then((r) => { s.riwayat = r; waktuRiwayat = Date.now(); }, (e) => console.warn(e.message))
    .finally(() => { janjiRiwayat = null; gambar(); });
}

function rute() {
  const [jenis, id] = location.hash.slice(1).split('/');
  if (jenis === 'aktivitas') return { halaman: 'aktivitas' };
  return { halaman: 'beranda', detail: (jenis === 'mesin' || jenis === 'aplikasi') && id ? { jenis, id: decodeURIComponent(id) } : null };
}

function susunTampilan() {
  if (!s.data) return { memuat: true, kini: Date.now() + s.selisih, status: { tingkat: 'memuat', ikon: 'loader-circle', kalimat: 'Memuat data', sub: 'Mengambil angka terbaru' }, mundur: null };
  const t = kini();
  s.basi = t - s.data.kini > (s.data.stale_after_s ?? 120) * 1000;
  if (s.basi) s.posisi = null;
  return s.posisi === null ? tampilanSekarang(s.data, t, s.basi) : tampilanMundur(s.data, s.riwayat, s.posisi, t);
}

let tampilan;
function gambar() {
  const r = rute(), L = layar();
  tampilan = susunTampilan();
  if (r.halaman === 'aktivitas' && s.posisi !== null) { s.posisi = null; tampilan = susunTampilan(); }
  const gaya = getComputedStyle(isi);
  const lebar = Math.floor(isi.clientWidth - parseFloat(gaya.paddingLeft) - parseFloat(gaya.paddingRight));
  halaman.dataset.halaman = r.halaman;
  halaman.dataset.keadaan = tampilan.memuat ? 'memuat' : tampilan.basi ? 'basi' : tampilan.mundur ? 'mundur' : 'segar';
  isi.setAttribute('aria-busy', String(!!tampilan.memuat));
  tempel(isi, r.halaman === 'aktivitas' ? aktivitas(tampilan, lebar, s.hari) : beranda(tampilan, lebar, s.geser));
  for (const a of document.querySelectorAll('#navigasi a')) {
    if (a.dataset.untuk === r.halaman) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = r.halaman === 'aktivitas' ? 'Aktivitas · Homelab' : tampilan.memuat || tampilan.status.tingkat === 'normal' ? 'Homelab' : `${tampilan.status.kalimat} · Homelab`;
  gambarDetail(r.detail, L);
}

/* ---------- detail panel ---------- */

let asal = null, dibukaDariSini = false;
function gambarDetail(d, L) {
  document.querySelectorAll('.terpilih').forEach((e) => e.classList.remove('terpilih'));
  if (!d || tampilan.memuat) { if (lembar.open) tutupLembar(); return; }
  if (d.jenis === 'aplikasi') muatRiwayat();
  const lebar = L === 'hp' ? Math.min(innerWidth, 700) - 32 : L === 'tegak' ? Math.floor((innerWidth - 48 - 46) / 2) : 392;
  const html = detail(d.jenis, d.id, tampilan, s.riwayat, lebar);
  if (!html) { history.replaceState(null, '', location.pathname + location.search); if (lembar.open) tutupLembar(); return; }
  const kunci = `${d.jenis}/${d.id}`, baru = lembar.dataset.isi !== kunci;
  lembar.dataset.isi = kunci;
  tempel(isiDetail, html);
  if (!lembar.open) { lembar.classList.remove('tutup-pelan'); lembar.showModal(); }
  if (baru) isiDetail.scrollTop = 0;
  const sumber = isi.querySelector(`[href="#${kunci}"]`);
  sumber?.closest('.aplikasi, .kartu:not(.daftar-mesin)')?.classList.add('terpilih');
}

function tutupLembar() {
  delete lembar.dataset.isi;
  lembar.close();
  // The card may have been redrawn while the panel was open, so look it up again.
  if (asal) isi.querySelector(`[href="${asal}"]`)?.focus({ preventScroll: true });
  asal = null;
}

function tutupDetail() {
  if (dibukaDariSini) { dibukaDariSini = false; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); gambar(); }
}

lembar.addEventListener('cancel', (e) => { e.preventDefault(); tutupDetail(); });
lembar.addEventListener('click', (e) => { if (e.target === lembar || e.target.closest('#tutup')) tutupDetail(); });

// Drag the grabber down to close the sheet.
isiDetail.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#pegangan') || layar() === 'laptop' || layar() === 'mendatar') return;
  const y0 = e.clientY, pegang = e.target.closest('#pegangan');
  let jarak = 0;
  pegang.setPointerCapture(e.pointerId);
  const gerak = (g) => { jarak = Math.max(0, g.clientY - y0); lembar.style.translate = `0 ${jarak}px`; };
  const lepas = () => {
    pegang.removeEventListener('pointermove', gerak);
    lembar.style.translate = '';
    if (jarak > 90) tutupDetail();
  };
  pegang.addEventListener('pointermove', gerak);
  pegang.addEventListener('pointerup', lepas, { once: true });
  pegang.addEventListener('pointercancel', lepas, { once: true });
});

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (a) {
    e.preventDefault();
    const h = a.getAttribute('href'), ada = !!rute().detail, keDetail = /^#(mesin|aplikasi)\//.test(h);
    if (keDetail && !ada) { asal = h; dibukaDariSini = true; }
    if (keDetail && ada) history.replaceState(null, '', h); else history.pushState(null, '', h === '#' ? location.pathname + location.search : h);
    gambar();
    if (!keDetail) scrollTo(0, 0);
    return;
  }
  const hari = e.target.closest('[data-hari]');
  if (hari) { s.hari = hari.getAttribute('aria-expanded') === 'true' ? null : Number(hari.dataset.hari); gambar(); }
  if (e.target.closest('#kembali')) { pindah(null); document.getElementById('gagang')?.focus({ preventScroll: true }); }
});
addEventListener('popstate', () => { dibukaDariSini = false; gambar(); });

/* ---------- handle on the 24 hour line ---------- */

function pindah(t) {
  if (t !== null) {
    muatRiwayat();
    const akhir = kini();
    t = Math.round(t / 60e3) * 60e3;
    t = t >= akhir - 60e3 ? null : Math.max(t, akhir - SEHARI * 60e3);
  }
  s.posisi = t;
  gambar();
}

function waktuDi(clientX) {
  const garis = document.getElementById('garis').getBoundingClientRect();
  return kini() - SEHARI * 60e3 * (1 - (clientX - garis.left - 1) / (garis.width - 12));
}

let tunggu = 0;
isi.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('#gagang');
  if (!g || e.button) return;
  e.preventDefault();
  g.focus({ preventScroll: true });
  g.setPointerCapture(e.pointerId);
  const pusat = g.getBoundingClientRect(), dx = e.clientX - (pusat.left + pusat.width / 2);
  const garis = document.getElementById('garis');
  s.geser = { w: garis.clientWidth, h: garis.clientHeight, label: !!garis.querySelector('text'), masalah: s.posisi === null ? tampilan.masalah : [] };
  let x = e.clientX;
  const gerak = (p) => { x = p.clientX; tunggu ||= requestAnimationFrame(() => { tunggu = 0; if (s.geser) pindah(waktuDi(x - dx)); }); };
  const lepas = () => {
    removeEventListener('pointermove', gerak); removeEventListener('pointerup', lepas); removeEventListener('pointercancel', lepas);
    s.geser = null;
    gambar();
  };
  addEventListener('pointermove', gerak); addEventListener('pointerup', lepas); addEventListener('pointercancel', lepas);
});
isi.addEventListener('click', (e) => {
  if (!e.target.closest('#garis') || e.target.closest('#gagang, a') || tampilan.memuat || tampilan.basi) return;
  pindah(waktuDi(e.clientX));
});
isi.addEventListener('keydown', (e) => {
  if (!e.target.closest('#gagang')) return;
  const langkah = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -60, PageUp: 60 }[e.key];
  if (langkah) pindah((s.posisi ?? kini()) + langkah * 60e3);
  else if (e.key === 'Home') pindah(kini() - SEHARI * 60e3);
  else if (e.key === 'End' || (e.key === 'Escape' && s.posisi !== null)) pindah(null);
  else return;
  e.preventDefault();
});

/* ---------- start ---------- */

// Keeps the page from shifting when the panel hides a scrollbar that takes up space.
document.documentElement.classList.toggle('bilah-gulir', innerWidth > document.documentElement.clientWidth);
if (contoh === 'mundur') { s.posisi = Date.parse('2026-12-28T12:18:00+07:00'); muatRiwayat(); }
gambar();
muatData();
setInterval(() => { if (!document.hidden) muatData(); }, JEDA);
document.addEventListener('visibilitychange', () => { if (!document.hidden) muatData(); });
// Only the age text changes every second; everything else waits for new data.
setInterval(() => {
  if (!s.data || document.hidden || contoh) return;
  const umur = kini() - s.data.kini, basi = umur > (s.data.stale_after_s ?? 120) * 1000;
  if (basi !== s.basi) gambar();
  else if (!basi && s.posisi === null && rute().halaman === 'beranda') document.getElementById('diperbarui').textContent = `Diperbarui ${lama(umur)} lalu`;
}, 1000);
let ubah = 0;
addEventListener('resize', () => { cancelAnimationFrame(ubah); ubah = requestAnimationFrame(gambar); });
