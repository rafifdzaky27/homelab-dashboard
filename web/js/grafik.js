import { jam, jamKe } from './format.js';

const MENIT = 60e3;
const HARI = 1440;
const svg = (w, h, isi, kelas = '') => `<svg class="gambar ${kelas}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${isi}</svg>`;
const garis = (d, warna = 'currentColor', lain = '') => `<path d="${d}" fill="none" stroke="${warna}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${lain}/>`;

/** How hard an event shakes the line: a dead machine shakes high, a reboot or warning low. */
const kuat = (e) => (e.level === 'warning' ? 0.45 : 1);

/** A calm wave plus one decaying shake per event. `ev` holds [x, strength]. */
function gelombang(mid, ev, { tinggi, tau, k, tenang = 1 }) {
  return (x) => {
    let v = (Math.sin(x * 0.31) * 0.35 + Math.sin(x * 0.113 + 2) * 0.45) * tenang;
    for (const [a, p] of ev) {
      const d = x - a;
      if (d > -2) v += p * tinggi * Math.exp(-Math.max(0, d) / tau) * Math.sin((d + 2) * k);
    }
    return mid - v;
  };
}

function telusur(a, b, f, batas) {
  let d = '';
  for (let x = a; x <= b + 0.01; x += 0.75) d += `${d ? 'L' : 'M'}${x.toFixed(2)} ${Math.max(2, Math.min(batas - 1, f(x))).toFixed(2)}`;
  return d;
}

export const posisiJejak = (w) => ({ dari: 1, sampai: w - 11 });

/**
 * The 24 hour line under the header (desain/skrip/jejak.js).
 * keadaan: normal, masalah, putus, basi or memuat. `posisi` is the rewound time in ms, or null.
 */
export function jejak({ w, h: H, kini, kejadian, keadaan, mulaiMasalah, posisi = null, label = true, ukuranLabel = 14, kosongKanan = 0, kosongKiri = 0 }) {
  const h = label ? H - 24 : H, mid = h * 0.6, x1 = w - 11, awal = kini - HARI * MENIT;
  const X = (ms) => 1 + ((ms - awal) / (HARI * MENIT)) * (x1 - 1);
  const kecil = w < 500;
  const ev = kejadian.map((e) => [X(e.start), kuat(e)]).filter(([x]) => x > -40);
  const y = gelombang(mid, ev, { tinggi: h * 0.4, tau: kecil ? 3.4 : 7, k: kecil ? 1.55 : 0.9 });
  let isi = '';

  if (label) {
    for (let t = Math.ceil(awal / 3600e3) * 3600e3; t <= kini; t += 3600e3) {
      const x = X(t), besar = jamKe(t) % 6 === 0;
      isi += `<rect x="${x.toFixed(2)}" y="${h - (besar ? 8 : 4)}" width="1" height="${besar ? 8 : 4}" fill="#fff" fill-opacity="${besar ? 0.69 : 0.35}"/>`;
      const dekat = posisi !== null && Math.abs(x - X(posisi)) < ukuranLabel * 7.5;
      const kanan = posisi === null ? (kecil ? 90 : 120) : kosongKanan;
      if (besar && x > Math.max(16, kosongKiri) && x < w - kanan && !dekat) isi += `<text x="${x.toFixed(2)}" y="${h + 5 + ukuranLabel}" text-anchor="middle" class="teks-jejak" font-size="${ukuranLabel}">${jam(t)}</text>`;
    }
    if (posisi === null) isi += `<text x="${w}" y="${h + 5 + ukuranLabel}" text-anchor="end" class="teks-jejak" font-size="${ukuranLabel}">Sekarang</text>`;
  }
  if (keadaan === 'memuat') return svg(w, H, isi + garis(`M1 ${mid}H${x1}`, '#FFFFFF73', 'stroke-dasharray="2 8"'));
  if (posisi !== null) {
    const p = X(posisi);
    return svg(w, H, `${isi}${garis(telusur(p, x1, y, h), '#FFFFFF73')}${garis(telusur(1, p, y, h))}<rect x="${p - 1}" y="0" width="2" height="${h}" fill="#fff"/>`);
  }

  const aktif = Math.max(kecil ? 46 : 58, x1 - X(mulaiMasalah ?? kini));
  const mulai = keadaan === 'masalah' || keadaan === 'putus' ? Math.max(1, x1 - aktif) : keadaan === 'basi' ? x1 - (kecil ? 44 : 64) : x1;
  isi += garis(telusur(1, mulai, y, h));
  if (keadaan === 'masalah') {
    const getar = (x) => {
      const d = x - mulai;
      return mid - Math.min(1, d / 6) * h * 0.44 * (0.45 + 0.55 * Math.exp(-d / 26)) * Math.sin(d * (kecil ? 0.95 : 0.72));
    };
    isi += garis(telusur(mulai, x1, getar, h), 'var(--warna-masalah)');
  }
  if (keadaan === 'putus') {
    isi += garis(`M${mulai + 6} ${mid - 5}l10 10m0 -10l-10 10`, 'var(--warna-masalah)', 'style="stroke-width:2.5"');
    isi += garis(`M${mulai + 24} ${mid}H${x1 - 14}`, 'var(--warna-masalah)', 'stroke-dasharray="1 7"');
  }
  if (keadaan === 'basi') {
    isi += garis(`M${mulai + 8} ${mid}H${x1 - 8}`, 'var(--status-offline)', 'stroke-dasharray="1 7"');
    isi += `<circle cx="${mulai}" cy="${y(mulai).toFixed(2)}" r="4" fill="var(--status-offline)"/>`;
  }
  return svg(w, H, isi);
}

/** One day in Aktivitas. `dari` and `sampai` limit the part that has data. */
export function jejakHari({ w, h, awal, dari, sampai, kejadian, redup, titik }) {
  const X = (ms) => ((ms - awal) / (HARI * MENIT)) * w;
  const kecil = w < 500, mid = h / 2;
  const y = gelombang(mid, kejadian.map((e) => [X(e.start), kuat(e)]), { tinggi: h * 0.37, tau: kecil ? 3.4 : 7, k: kecil ? 1.55 : 0.9, tenang: 0 });
  const landai = (x) => y(x) - Math.sin(x * 0.045 + awal / 864e5) * 0.7 - Math.sin(x * 0.017) * 0.5;
  let isi = [6, 12, 18].map((j) => `<rect x="${(w * j) / 24}" y="${mid - 4}" width="1" height="8" fill="#fff" fill-opacity=".35"/>`).join('');
  const a = Math.max(1, X(dari)), b = Math.min(w - 1, X(sampai));
  if (b > a) isi += garis(telusur(a, b, landai, h), redup ? '#FFFFFFBF' : '#fff');
  if (titik) isi += `<circle cx="${b}" cy="${landai(b).toFixed(2)}" r="4" fill="#fff"/>`;
  return svg(w, h, isi);
}

export function jejakBesar({ w, h, dari, sampai, kejadian }) {
  const X = (ms) => ((ms - dari) / (sampai - dari)) * w;
  const kecil = w < 500;
  const f = gelombang(h / 2, kejadian.map((e) => [X(e.start), kuat(e)]), { tinggi: h * 0.44, tau: kecil ? 5.5 : 12, k: kecil ? 0.8 : 0.42, tenang: 0.8 });
  return svg(w, h, garis(telusur(1, w - 1, f, h), '#fff'));
}

function halus(titik) {
  let d = `M${titik[0].map((n) => n.toFixed(1)).join(' ')}`;
  for (let i = 1; i < titik.length; i++) {
    const p = titik[i - 1], q = titik[i], x = ((p[0] + q[0]) / 2).toFixed(1);
    d += `C${x} ${p[1].toFixed(1)} ${x} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
  }
  return d;
}

/** Splits a series at its gaps, so missing data is a break in the line and never a guess. */
function potong(nilai) {
  const hasil = [[]];
  nilai.forEach((v, i) => (v == null ? hasil.push([]) : hasil.at(-1).push([i, v])));
  return hasil.filter((p) => p.length > 1);
}

/** Small line on a card. The shape is stretched by CSS, the end dot is HTML so it stays round. */
export function grafikMini(nilai, tinggi) {
  if (!nilai?.some((v) => v != null)) return '<div class="mini kosong"></div>';
  const N = 34, r = 3;
  const v = Array.from({ length: N }, (_, i) => {
    const bagian = nilai.slice(Math.floor((i * nilai.length) / N), Math.max(Math.floor((i * nilai.length) / N) + 1, Math.floor(((i + 1) * nilai.length) / N))).filter((x) => x != null);
    return bagian.length ? bagian.reduce((a, b) => a + b) / bagian.length : null;
  });
  const ada = v.filter((x) => x != null), rata = ada.reduce((a, b) => a + b) / ada.length;
  const m = Math.max(...ada.map((x) => Math.abs(x - rata))) || 1, g = Math.min(1, m / 14), ruang = tinggi / 2 - r - 1;
  const mid = tinggi / 2 + ((50 - rata) / 50) * ruang * (1 - g) * 0.55, amp = ruang * (0.18 + 0.82 * g);
  const Y = (x) => Math.max(r, Math.min(tinggi - r, mid - ((x - rata) / m) * amp));
  const d = potong(v).map((p) => halus(p.map(([i, x]) => [(i / (N - 1)) * 100, Y(x)]))).join('');
  const akhir = v.at(-1);
  return `<div class="mini"><svg viewBox="0 0 100 ${tinggi}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${akhir == null ? '' : `<i style="top:${(Y(akhir) - r).toFixed(1)}px"></i>`}</div>`;
}

/** Detail chart with its highest and lowest point marked. */
export function grafikRinci({ nilai, w, h, awal, akhir, satuan }) {
  const x1 = w - 5, atas = 22, bawah = h - 22, n = nilai.length;
  const ada = nilai.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (ada.length < 2) return '<p class="tak-ada">Belum ada data untuk rentang ini</p>';
  const maks = ada.reduce((a, b) => (b[1] > a[1] ? b : a)), min = ada.reduce((a, b) => (b[1] < a[1] ? b : a));
  // A nearly flat series stays nearly flat instead of being blown up to full height.
  const kurang = Math.max(0, 4 - (maks[1] - min[1])) / 2, lo = min[1] - kurang, hi = maks[1] + kurang;
  const X = (i) => 1 + (i / (n - 1)) * (x1 - 1), Y = (v) => bawah - ((v - lo) / (hi - lo)) * (bawah - atas);
  let isi = [0, 1, 2, 3].map((i) => `<rect x="${1 + ((x1 - 2) * i) / 3}" y="${h - 5}" width="1" height="5" fill="#fff" fill-opacity=".5"/>`).join('');
  isi += potong(nilai).map((p) => garis(p.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(''))).join('');
  const [ia, va] = ada.at(-1);
  isi += `<circle cx="${X(ia)}" cy="${Y(va)}" r="4" fill="#fff"/>`;
  let label = '';
  if (maks[1] - min[1] >= 1) {
    for (const [[i, v], nama, dy] of [[maks, 'Tertinggi', -25], [min, 'Terendah', 9]]) {
      isi += `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="var(--latar-gelap)" stroke="#fff" stroke-width="2"/>`;
      label += `<span class="tanda" style="left:${Math.max(48, Math.min(w - 48, X(i))).toFixed(1)}px;top:${(Y(v) + dy).toFixed(1)}px">${nama} ${satuan(v)}</span>`;
    }
  }
  const sumbu = [0, 1, 2, 3].map((i) => `<span style="left:${1 + ((x1 - 2) * i) / 3}px">${jam(awal + ((akhir - awal) * i) / 3)}</span>`).join('');
  return `<div class="bidang" style="height:${h + 20}px">${svg(w, h, isi)}${label}<div class="sumbu">${sumbu}</div></div>`;
}

/** Real disk history, then a dotted line to the moment the disk is full. */
export function grafikPerkiraan(disk) {
  if (!disk || disk.length < 2) return '';
  const lo = Math.min(...disk), Y = (v) => 38 - ((v - lo) / (100 - lo)) * 31.5;
  const titik = disk.map((v, i) => [1 + (i / (disk.length - 1)) * 59, Y(v)]), [x, y] = titik.at(-1);
  return `<svg class="perkiraan" width="96" height="48" viewBox="0 0 96 48" aria-hidden="true"><path d="M0 6.5H96" stroke="#fff" stroke-opacity=".55"/>${garis(halus(titik), '#fff')}${garis(`M${x + 5} ${y - 1.5}L85 8.5`, 'var(--warna-masalah)', 'stroke-dasharray="2 5"')}<circle cx="${x}" cy="${y}" r="3" fill="#fff"/><circle cx="89.5" cy="6.5" r="4.5" fill="var(--latar-gelap)" stroke="var(--warna-masalah)" stroke-width="2"/></svg>`;
}
