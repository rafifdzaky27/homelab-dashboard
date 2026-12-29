import { esc, ikon } from './dom.js';
import { lama, menyala, respons, ukuran, awalHari } from './format.js';
import { jejak, grafikPerkiraan } from './grafik.js';
import { STATUS, barisMesin, barisStatus, ikonBenda, kerangka, layar, lencana, metrik, nilai, ringkasan, statusTampil, tautLuar, titik } from './komponen.js';
import { keteranganMasalah } from './tampilan.js';

const HARI = 864e5;
const LEBAR_KARTU_MASALAH = { laptop: [670, 16], mendatar: [565, 12], tegak: [560, 12] };

export function beranda(v, lebar, geser) {
  const L = layar();
  return `${kepala(v, L)}${bagianJejak(v, L, lebar, geser)}
    <section class="perangkat" data-kunci="perangkat" aria-label="Devices">${v.memuat ? perangkatMemuat(L) : perangkat(v, L)}</section>
    <section class="bagian" data-kunci="mesin"><h2>Machines</h2>${v.memuat ? mesinMemuat(L) : mesin(v, L)}</section>
    <section class="bagian" data-kunci="aplikasi"><h2>Apps</h2>${v.memuat ? aplikasiMemuat(L) : aplikasi(v, L)}</section>`;
}

function kepala(v, L) {
  const sub = L === 'tegak' && v.status.subPendek ? v.status.subPendek : v.status.sub;
  return `<header class="kepala" data-kunci="kepala"><div class="identitas"><h1>Homelab</h1>
    <div class="baris-status">${barisStatus(v.status)}<p class="diperbarui" id="diperbarui">${esc(sub)}</p></div></div>${ringkasan(v)}</header>`;
}

/* ---------- 24 hour line and problem cards ---------- */

function ukuranJejak(L, lebar, adaMasalah, posisi) {
  if (!adaMasalah || posisi !== null) return { w: lebar, h: L === 'hp' ? 132 : 84, label: true };
  if (L === 'hp') return { w: lebar, h: 28, label: false };
  const [kartu, jarak] = LEBAR_KARTU_MASALAH[L];
  // The line keeps the left part and the card takes the right part, both scale on in-between widths.
  const w = Math.round(L === 'laptop' ? lebar - (lebar - 20) / 2 - jarak : L === 'mendatar' ? lebar - (lebar - 16) / 2 - jarak : Math.max(120, lebar - kartu - jarak));
  return { w, h: 84, label: L !== 'tegak' };
}

function keteranganJejak(v, L, u, X, posisi, geser) {
  const kecil = u.w < 500;
  if (posisi !== null) {
    if (!v.mundur?.teks || geser) return '';
    const x = X(posisi) + (kecil ? 32 : 67), lebarTeks = v.mundur.teks.length * 7.2;
    const kiri = x + lebarTeks < u.w - 8 ? x : Math.max(0, X(posisi) - lebarTeks - 24);
    return `<p class="ket-jejak tegas" style="left:${kiri.toFixed(0)}px">${esc(v.mundur.teks)}</p>`;
  }
  if (!u.label) return '';
  const awal = v.kini - HARI;
  const selesai = v.data.kejadian.filter((e) => e.end && e.end > awal);
  const hariIni = awalHari(v.kini);
  const kapan = selesai.every((e) => e.start < hariIni) ? 'yesterday' : selesai.every((e) => e.start >= hariIni) ? 'today' : 'in 24 hours';
  const teks = selesai.length ? `${selesai.length} ${selesai.length === 1 ? 'event' : 'events'} ${kapan}, all recovered` : 'Quiet for 24 hours';
  const lebarTeks = teks.length * 7 + 24;
  // Put the text in the first gap that is wide enough, from the newest event back.
  // A problem that is still going on fills the line up to now, so the text has to end before it.
  const akhir = v.masalah?.length ? X(Math.min(...v.masalah.map((p) => p.since))) - 8 : Infinity;
  const batas = [-20, ...selesai.map((e) => X(e.start)).filter((x) => x < akhir), Math.min(akhir, u.w - (kecil ? 40 : 60))];
  let kiri = -1;
  for (let i = batas.length - 2; i >= 0; i--) {
    const mulai = batas[i] + (kecil ? 23 : 34);
    if (mulai + lebarTeks <= batas[i + 1]) { kiri = mulai; break; }
  }
  if (kiri < 0) return '';
  return `<a class="ket-jejak" href="#aktivitas" style="left:${kiri.toFixed(0)}px">${teks}${ikon('chevron-right', 16)}</a>`;
}

function bagianJejak(v, L, lebar, geser) {
  const posisi = v.mundur?.t ?? null;
  const masalah = v.mundur ? [] : v.masalah ?? [];
  // While the handle is being dragged the line keeps its width, otherwise it would jump under the finger.
  const u = geser ?? ukuranJejak(L, lebar, masalah.length > 0, posisi);
  const kartu = geser?.masalah ?? masalah;
  const x1 = u.w - 11, X = (t) => 1 + ((t - (v.kini - HARI)) / HARI) * (x1 - 1);
  const keadaan = v.memuat ? 'memuat' : v.basi ? 'basi' : kartu.some((p) => p.level === 'internet') ? 'putus' : kartu.length ? 'masalah' : 'normal';
  const p = posisi === null ? x1 : X(posisi);
  const tombolKiri = posisi !== null && p > u.w - (L === 'hp' ? 250 : 280);
  const gambar = jejak({
    w: u.w, h: u.h, label: u.label, kini: v.kini, keadaan, posisi, ukuranLabel: L === 'hp' ? 13 : 14,
    kejadian: (v.data?.kejadian ?? []).filter((e) => e.end), mulaiMasalah: kartu.length ? Math.min(...kartu.map((q) => q.since)) : null,
    kosongKanan: tombolKiri || geser ? 40 : L === 'hp' ? 210 : 230, kosongKiri: tombolKiri && !geser ? 230 : 0,
  });
  const mid = (u.label ? u.h - 24 : u.h) * 0.6;
  const menit = posisi === null ? 0 : Math.round((posisi - v.kini) / 60e3);
  const gagang = v.memuat || v.basi ? '' : `<div class="gagang" id="gagang" role="slider" tabindex="0" aria-label="Look back at the last 24 hours" aria-orientation="horizontal"
      aria-valuemin="-1440" aria-valuemax="0" aria-valuenow="${menit}" aria-valuetext="${posisi === null ? 'Now' : esc(v.mundur.label)}" style="left:${p.toFixed(1)}px;top:${mid}px">
      <span>${posisi === null ? '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M11.5 5.5 7.5 10l4 4.5"/></svg>' : '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M7 6.5 4 10l3 3.5M13 6.5l3 3.5-3 3.5"/></svg>'}</span></div>`;
  const lebarPil = L === 'hp' ? 114.4 : 123.2;
  const pil = posisi === null ? '' : `<p class="pil-jam" style="left:${Math.max(0, Math.min(u.w - lebarPil, p - lebarPil / 2)).toFixed(1)}px;width:${lebarPil}px;top:${(u.label ? u.h - 24 : u.h) - 4}px">${esc(v.mundur.label)}</p>`;
  const kembali = posisi === null || geser ? '' : `<button class="kembali-sekarang ${tombolKiri ? 'kiri' : ''}" id="kembali" type="button">Back to now${ikon('arrow-right', 16)}</button>`;
  const tingkat = v.basi || v.memuat ? '' : kartu.length ? (kartu[0].level === 'warning' ? 'cek' : 'mati') : '';
  return `<section class="jejak ${tingkat}" data-kunci="jejak" aria-label="Last 24 hours"><div class="garis-jejak" id="garis" style="width:${u.w}px;height:${u.h}px">${gambar}${v.memuat ? '' : keteranganJejak(v, L, u, X, posisi, geser)}${pil}${gagang}</div>
    ${kembali}${kartu.length ? `<ul class="masalah ${kartu.length > 1 ? 'banyak' : ''}">${kartu.map((q) => kartuMasalah(q, v, L)).join('')}</ul>` : ''}</section>`;
}

function kartuMasalah(p, v, L) {
  const k = keteranganMasalah(p, v.kini), tingkat = p.level === 'warning' ? 'cek' : 'mati';
  const simbol = { internet: 'wifi-off', down: 'circle-x', warning: 'triangle-alert' }[p.level];
  const grafana = p.grafana_url ? `<a class="tombol" href="${esc(p.grafana_url)}" ${tautLuar}>Open in Grafana${ikon('arrow-up-right', 18)}</a>` : '';
  const sempit = innerWidth < 1140, ringkas = (sempit && p.text.length > 34) || (L === 'mendatar' && p.forecast);
  if (L !== 'hp') return `<li class="kartu-masalah ${tingkat}" data-kunci="${esc(p.id)}">${ikon(simbol, 28)}<div><p class="kalimat">${esc(p.text)}</p><p class="label">${esc(ringkas ? k.perkiraan || k.pendek : k.panjang)}</p></div>${p.forecast && !sempit ? grafikPerkiraan(p.forecast.disk) : ''}${grafana}</li>`;
  // A sentence of two lines leaves no room for the forecast line, so the forecast replaces the start time.
  const panjang = p.text.length > 34 || innerWidth < 390, bawah = panjang && k.perkiraan ? k.perkiraan : k.pendek;
  return `<li class="kartu-masalah ${tingkat}" data-kunci="${esc(p.id)}"><div class="isi">${ikon(simbol, 22)}<p class="kalimat">${esc(p.text)}</p></div>
    ${k.perkiraan && !panjang ? `<p class="baris-perkiraan">${esc(k.perkiraan)}</p>` : ''}<div class="bawah"><p class="label">${esc(bawah)}</p>${grafana}</div></li>`;
}

/* ---------- devices ---------- */

const gambar = (id, redup) => `<div class="panggung"><img src="aset/perangkat/${id}.webp" alt="" decoding="async" ${redup ? 'class="redup"' : ''}></div>`;
const tepi = (s) => (s === 'warning' ? 'cek' : s === 'down' ? 'mati' : '');

function namai(d, status, tambahan = '') {
  return `aria-label="${esc([d.name, STATUS[status]?.teks, tambahan].filter(Boolean).join(', '))}"`;
}

function perangkat(v, L) {
  return v.fisik.map((d) => (d.id === 'server' ? server(d, v, L) : kecil(d, v, L))).join('') + infrastruktur(v, L);
}

function fakta(d) {
  return [[d.disk_label ?? 'Disk', d.disk, undefined], ['Temp', d.temp, (t) => `${Math.round(t)} °C`], ['Uptime', d.uptime_s, menyala]]
    .filter(([, x]) => x != null).map(([l, x, f]) => `<p><span class="label">${l}</span>${nilai(x, f)}</p>`).join('');
}

function server(d, v, L) {
  const s = statusTampil(d, v), tinggi = { laptop: 36, mendatar: 30, tegak: 34, hp: 24 }[L];
  return `<a class="kartu lebar server ${tepi(s)}" href="#mesin/server" data-kunci="server" ${namai(d, s, d.cpu == null ? '' : `CPU ${Math.round(d.cpu)}%, RAM ${Math.round(d.ram)}%`)}>${gambar('server')}
    <div class="data"><div><div class="kepala-kartu"><h3>${esc(d.name)}</h3>${lencana(s)}</div><p class="label sub">${esc(d.subtitle)}</p></div>
    <div class="isi"><div class="dua">${metrik('CPU', d.cpu, d.history?.cpu, tinggi)}${metrik('RAM', d.ram, d.history?.ram, tinggi)}</div><div class="fakta">${fakta(d)}</div></div></div></a>`;
}

function kecil(d, v, L) {
  const s = statusTampil(d, v), lihat = d.last_seen ? lama(v.kini - d.last_seen) : null;
  const hilang = d.tanpaRiwayat, disk = d.disk != null;
  let baris = '', isi = '';
  if (L === 'hp') {
    if (hilang) baris = `${titik('unknown')}<span>No history</span>`;
    else if (d.id === 'mybook') baris = `${tepi(s) ? titik(s) : ''}<span class="${v.basi ? 'pudar' : ''}">${[d.size, disk ? `${Math.round(d.disk)}% used` : 'no data yet'].filter(Boolean).join(', ')}</span>`;
    else baris = `${titik(s)}<span>${d.status === 'offline' && lihat ? `Offline ${lihat}` : (STATUS[d.status] ?? STATUS.unknown).teks}</span>`;
    baris = `<p class="label sub">${baris}</p>`;
  } else {
    baris = `<p class="label sub">${esc(d.subtitle ?? '')}</p>`;
    if (hilang) isi = '<p class="terang">History is not kept</p>';
    else if (d.id === 'mybook') isi = disk ? `<div class="kapasitas"><p class="baris"><span class="label">Used</span>${nilai(d.disk)}</p><div class="bilah"><i style="width:${Math.min(100, d.disk)}%"></i></div></div>` : '<p class="terang">No data yet</p>';
    else if (d.status === 'offline') isi = `<p class="terang">${lihat ? `Last seen ${lihat} ago` : 'Last seen is unknown'}</p>`;
    else if (d.tailscale?.rx_bytes != null) isi = lalulintas(d.tailscale);
  }
  const lencanaTampil = L !== 'hp' && (d.id !== 'mybook' || tepi(s) || s === 'unknown' && !v.basi || v.basi);
  return `<a class="kartu kecil ${tepi(s)}" href="#mesin/${d.id}" data-kunci="${d.id}" ${namai(d, hilang ? 'unknown' : s)}>${gambar(d.id, hilang)}
    <div><div class="kepala-kartu"><h3>${esc(d.name)}</h3>${lencanaTampil ? lencana(s) : ''}</div>${baris}</div>${isi}</a>`;
}

// Tailscale counts from the server's side: what the server received is what the laptop sent.
export const lalulintas = (t) => `<div class="lalulintas"><p class="label">Tailscale</p><div><p class="baris"><span class="label">Sent</span>${nilai(t.rx_bytes, ukuran)}</p><p class="baris"><span class="label">Received</span>${nilai(t.tx_bytes, ukuran)}</p></div></div>`;

function infrastruktur(v, L) {
  const s = v.basi ? 'unknown' : v.infraStatus;
  const layanan = v.infra.map((d) => {
    const x = statusTampil(d, v), buruk = x === 'down' || x === 'warning';
    return `<li class="${tepi(x)}">${titik(x)}<span>${esc(d.name)}${buruk ? (x === 'down' ? ' down' : ' to check') : ''}</span></li>`;
  }).join('');
  return `<a class="kartu lebar infra ${tepi(s)}" href="#mesin/infra" data-kunci="infra" aria-label="Infrastructure, ${v.infraNormal} of ${v.infra.length} normal">${L === 'hp' ? '' : gambar('infrastruktur')}
    <div class="data"><div><div class="kepala-kartu"><h3>Infrastructure</h3>${tepi(s) || (v.basi && L !== 'hp') ? lencana(s) : ''}</div><p class="jumlah-normal"><span class="angka">${v.infraNormal} of ${v.infra.length} normal</span></p></div>
    <div class="isi"><ul class="layanan">${layanan}</ul><div class="dua"><p class="baris"><span class="label">Highest CPU</span>${nilai(v.infraCpu)}</p><p class="baris"><span class="label">Highest RAM</span>${nilai(v.infraRam)}</p></div></div></div></a>`;
}

/* ---------- machines ---------- */

function mesin(v, L) {
  if (L === 'hp') return `<div class="kartu daftar-mesin">${v.mesin.map((d) => barisMesin(d, v)).join('')}</div>`;
  return `<div class="kisi-mesin">${v.mesin.map((d) => {
    const s = statusTampil(d, v);
    return `<a class="kartu mesin ${tepi(s)}" href="#mesin/${d.id}" data-kunci="${d.id}" ${namai(d, s, d.cpu == null ? '' : `CPU ${Math.round(d.cpu)}%, RAM ${Math.round(d.ram)}%`)}>${tepi(s) ? lencana(s, 'melayang') : ''}
      <div class="atas"><span class="ikon-mesin">${ikonBenda(d.id)}</span>${d.containers ? `<p class="container"><b class="angka">${d.containers}</b><span class="label">${d.containers === 1 ? 'container' : 'containers'}</span></p>` : ''}</div>
      <h3>${esc(d.name)}</h3><div class="dua">${metrik('CPU', d.cpu, d.history?.cpu, 30)}${metrik('RAM', d.ram, d.history?.ram, 30)}</div></a>`;
  }).join('')}</div>`;
}

/* ---------- apps ---------- */

function aplikasi(v, L) {
  return `<div class="kisi-aplikasi">${v.apps.map((a) => {
    const s = v.basi ? 'unknown' : a.status, mati = s === 'down';
    const kunci = `data-kunci="${a.id}"`, buka = `class="buka" href="${esc(a.url)}" ${tautLuar}`;
    if (L === 'hp') {
      const ubin = `<span class="ubin ${mati ? 'mati' : ''}">${ikonBenda(a.id)}${a.status ? `<span class="sudut">${titik(s)}</span>` : ''}</span>`;
      return `<div class="aplikasi" ${kunci}><a ${buka} aria-label="Open ${esc(a.name)}">${ubin}${a.status ? '' : `<span class="nama">${esc(a.name)}</span>`}</a>${a.status ? `<a class="nama rinci" href="#aplikasi/${a.id}" aria-label="Details of ${esc(a.name)}, ${STATUS[s].teks}">${esc(a.name)}</a>` : ''}</div>`;
    }
    const waktu = mati ? (v.masalah.some((p) => p.level === 'internet') ? 'Offline' : 'Down') : a.latency_ms == null ? '–' : respons(a.latency_ms);
    const kanan = a.status ? `<a class="rinci ${mati ? 'mati' : ''}" href="#aplikasi/${a.id}" aria-label="Details of ${esc(a.name)}, ${STATUS[s].teks}, ${waktu}">${titik(s)}<span class="label angka">${waktu}</span></a>` : `<span class="keluar">${ikon('arrow-up-right', 16)}</span>`;
    return `<div class="aplikasi kaca" ${kunci}><a ${buka}>${ikonBenda(a.id)}<span class="nama">${esc(a.name)}</span></a>${kanan}</div>`;
  }).join('')}</div>`;
}

/* ---------- loading: the same boxes with placeholder bars ---------- */

const k = kerangka;
const ulang = (n, html) => Array.from({ length: n }, () => html).join('');
const siluet = (w, h) => `<div class="panggung"><span class="kerangka" style="width:${w};height:${h};border-radius:16px"></span></div>`;
const metrikK = (tinggi) => `<div class="metrik"><p class="baris">${k(28)}${k(38, 13)}</p><div class="mini" style="height:${tinggi}px;display:grid;align-items:center"><span class="kerangka" style="width:100%;height:3px"></span></div></div>`;

function perangkatMemuat(L) {
  const hp = L === 'hp', tinggi = { laptop: 36, mendatar: 30, tegak: 34, hp: 24 }[L];
  const kecilK = (w, isi) => `<div class="kartu kecil">${siluet(w, hp ? '100%' : '86%')}<div><div class="kepala-kartu"><h3>${k(hp ? 86 : 113, hp ? 13 : 16)}</h3>${hp ? '' : k(86, 28)}</div><p class="label sub">${hp ? k(8, 8) : ''}${k(hp ? 78 : 172)}</p></div>${hp ? '' : isi}</div>`;
  const garis = `<p class="terang">${k(172)}</p>`;
  return `<div class="kartu lebar server">${siluet(hp ? '96%' : '62%', hp ? '100%' : '94%')}<div class="data"><div><div class="kepala-kartu"><h3>${k(hp ? 90 : 165, 16)}</h3>${k(hp ? 82 : 90, 28)}</div><p class="label sub">${k(hp ? 146 : 226)}</p></div>
      <div class="isi"><div class="dua">${metrikK(tinggi)}${metrikK(tinggi)}</div><div class="fakta">${ulang(3, `<p><span class="label">${k(36)}</span><span class="angka">${k(48, 13)}</span></p>`)}</div></div></div></div>
    ${kecilK('72%', garis)}${kecilK('42%', garis)}${kecilK('34%', garis)}${kecilK('22%', garis)}
    <div class="kartu lebar infra">${hp ? '' : siluet('100%', '86%')}<div class="data"><div><div class="kepala-kartu"><h3>${k(200, 16)}</h3></div><p class="jumlah-normal">${k(200, 13)}</p></div>
      <div class="isi"><ul class="layanan">${ulang(6, `<li>${k(8, 8)}<span>${k(48)}</span></li>`)}</ul><div class="dua">${ulang(2, `<p class="baris">${k(76)}${k(34, 13)}</p>`)}</div></div></div></div>`;
}

function mesinMemuat(L) {
  if (L === 'hp') return `<div class="kartu daftar-mesin">${ulang(8, `<div class="baris-mesin"><span class="ikon-mesin">${k(32, 32)}</span><span class="nama-mesin">${k(110, 12)}</span><span class="kolom">${k(28)}${k(32, 12)}</span><span class="kolom">${k(28)}${k(32, 12)}</span></div>`)}</div>`;
  return `<div class="kisi-mesin">${ulang(8, `<div class="kartu mesin"><div class="atas"><span class="kerangka" style="width:44px;height:44px;border-radius:12px"></span></div><h3>${k(120, 16)}</h3><div class="dua">${metrikK(30)}${metrikK(30)}</div></div>`)}</div>`;
}

function aplikasiMemuat(L) {
  if (L === 'hp') return `<div class="kisi-aplikasi">${ulang(15, `<div class="aplikasi"><span class="buka"><span class="ubin"></span><span class="nama">${k(54)}</span></span></div>`)}</div>`;
  return `<div class="kisi-aplikasi">${ulang(15, `<div class="aplikasi kaca"><span class="buka"><span class="kerangka benda" style="border-radius:10px"></span><span class="nama">${k(76, 12)}</span></span><span class="keluar">${k(48)}</span></div>`)}</div>`;
}

