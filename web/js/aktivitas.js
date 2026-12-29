import { esc, ikon } from './dom.js';
import { awalHari, hariPendek, jam, lama, namaHari, tanggal, waktu } from './format.js';
import { jejakBesar, jejakHari } from './grafik.js';
import { barisStatus, layar, ringkasan } from './komponen.js';

const HARI = 864e5, JAM = 3600e3;
// name column, summary column, gap, side padding, line heights (today, open, other), magnifier height
const UKURAN = {
  laptop: [110, 100, 20, 24, 60, 64, 56, 100], mendatar: [100, 90, 16, 20, 56, 60, 52, 84],
  tegak: [100, 84, 14, 20, 70, 72, 70, 110], hp: [74, 66, 8, 14, 50, 52, 42, 54],
};

export function aktivitas(v, lebar, dibuka) {
  const L = layar(), U = UKURAN[L];
  const semua = v.memuat ? [] : v.data.kejadian;
  const hariIni = awalHari(v.kini);
  const hari = Array.from({ length: 7 }, (_, i) => {
    const awal = hariIni - i * HARI;
    return { awal, i, kejadian: semua.filter((e) => e.start >= awal && e.start < awal + HARI) };
  });
  const terbuka = dibuka === undefined ? hari.find((h) => h.kejadian.length)?.awal : dibuka;
  const kini = hari[0].kejadian, akhir = semua.map((e) => e.end ?? v.kini).sort((a, b) => b - a)[0];
  const berjalan = semua.some((e) => !e.end) || v.masalah?.length;
  const status = v.memuat || v.basi ? v.status : { tingkat: berjalan ? 'mati' : 'normal', ikon: berjalan ? 'circle-x' : 'circle-check', kalimat: kini.length ? `${kini.length} ${kini.length === 1 ? 'event' : 'events'} today` : 'Quiet today' };
  if (!v.memuat && !v.basi && v.status.tingkat !== 'normal') Object.assign(status, { tingkat: v.status.tingkat, ikon: v.status.ikon, kalimat: kini.length ? status.kalimat : v.status.kalimat });
  const terakhir = v.memuat ? v.status.sub : akhir ? `Last event ${waktu(akhir, v.kini)}` : 'No events recorded yet';

  const kepala = L === 'hp'
    ? `<header class="kepala" data-kunci="kepala"><div class="identitas"><p class="h1">Homelab</p><h1 class="judul-halaman">Activity</h1><p class="diperbarui">${esc(status.kalimat)}. ${esc(terakhir)}.</p></div></header>`
    : `<header class="kepala" data-kunci="kepala"><div class="identitas"><h1>Activity</h1><div class="baris-status">${barisStatus(status)}<p class="diperbarui">${esc(terakhir)}</p></div></div>
      ${L === 'laptop' ? `<a class="tombol-kaca kembali-beranda" href="#">${ikon('arrow-left', 17)}Back to Home</a>` : ''}${ringkasan(v)}</header>`;

  const lebarGaris = lebar - 2 * U[3] - U[0] - U[1] - 2 * U[2], kiri = U[3] + U[0] + U[2];
  const skala = [0, 6, 12, 18].map((j) => `<span style="left:${kiri + (lebarGaris * j) / 24}px">${String(j).padStart(2, '0')}:00</span>`).join('');
  return `${kepala}<section class="tujuh-hari" data-kunci="tujuh" aria-label="Last seven days"><div class="skala-jam" aria-hidden="true">${skala}</div>${v.memuat ? '' : hari.map((h) => baris(h, v, { L, U, lebar, lebarGaris, kiri, terbuka })).join('')}</section>`;
}

function baris(h, v, o) {
  const { L, U } = o, n = h.kejadian.length, buka = n > 0 && h.awal === o.terbuka;
  const nama = h.i === 0 ? 'Today' : h.i === 1 ? 'Yesterday' : L === 'hp' ? namaHari(h.awal).slice(0, 3) : namaHari(h.awal);
  const tgl = h.i < 2 ? hariPendek(h.awal) : tanggal(h.awal);
  const sampai = Math.min(h.awal + HARI, v.kini), dari = Math.max(h.awal, v.data.sejakData ?? h.awal);
  const tanpaData = dari >= sampai;
  const tinggi = buka ? U[5] : h.i === 0 ? U[4] : U[6];
  const gambar = jejakHari({ w: o.lebarGaris, h: tinggi, awal: h.awal, dari, sampai, kejadian: h.kejadian, redup: h.i > 0 && !n, titik: h.i === 0 });
  const isi = `<span class="nama-hari"><b>${nama}</b><span class="label">${tgl}</span></span>${gambar}<span class="ringkas-hari ${n ? 'ada' : ''}">${n ? `${n} ${n === 1 ? 'event' : 'events'}` : tanpaData ? 'No data yet' : 'Quiet'}</span>`;
  const gaya = `style="height:${tinggi}px"`;
  if (!n) return `<div class="hari" data-kunci="${h.awal}" ${gaya}>${isi}</div>`;
  const tombol = `<button type="button" class="hari" data-hari="${h.awal}" aria-expanded="${buka}" ${gaya}>${isi}</button>`;
  return `<div class="hari-berisi ${buka ? 'kartu terbuka' : ''}" data-kunci="${h.awal}">${tombol}${buka ? pembesar(h, v, o) : ''}</div>`;
}

function pembesar(h, v, o) {
  const { L, U, lebar } = o, sisi = U[3], w = lebar - 2 * sisi, t = U[7];
  const dari = Math.floor(h.kejadian[0].start / JAM) * JAM;
  const sampai = Math.max(dari + JAM, Math.ceil((h.kejadian.at(-1).start + 1) / JAM) * JAM);
  const X = (ms) => o.kiri + ((ms - h.awal) / HARI) * o.lebarGaris, a = X(dari), b = X(sampai);
  const naik = L === 'laptop' || L === 'tegak' ? 6 : 0;
  const corong = `<svg class="corong" width="${lebar}" height="38" viewBox="0 -8 ${lebar} 38" aria-hidden="true"><path d="M${a} ${naik ? 0 : -8}V${naik}L${sisi} 30H${lebar - sisi}L${b} ${naik}V${naik ? 0 : -8}" fill="#FFFFFF0D" stroke="#FFFFFF80"/></svg>`;
  const sumbu = [dari, (dari + sampai) / 2, sampai].map((x) => `<span>${jam(x)}</span>`).join('');
  const berdampingan = (L === 'laptop' || L === 'mendatar') && h.kejadian.length <= 3;
  const urut = berdampingan ? h.kejadian : [...h.kejadian].reverse();
  let tali = '';
  if (berdampingan) {
    const n = urut.length, lebarKartu = (w - 16 * (n - 1)) / n;
    tali = `<svg class="tali" width="${lebar}" height="26" viewBox="0 0 ${lebar} 26" aria-hidden="true">${urut.map((e, i) => {
      const x = sisi + ((e.start - dari) / (sampai - dari)) * w, y = sisi + i * (lebarKartu + 16) + lebarKartu / 2;
      return `<path d="M${x.toFixed(1)} 0v${i % 2 ? 16 : 8}H${y.toFixed(1)}V26" fill="none" stroke="#FFFFFF80"/>`;
    }).join('')}</svg>`;
  }
  return `<div class="pembesar">${corong}<div class="alas" style="height:${t}px">${jejakBesar({ w, h: t, dari, sampai, kejadian: h.kejadian })}</div><div class="sumbu-besar">${sumbu}</div></div>${tali}
    <ul class="kejadian ${berdampingan ? 'berdampingan' : ''}">${urut.map((e) => satu(e, v, L)).join('')}</ul>`;
}

function satu(e, v, L) {
  const reboot = e.kind === 'reboot';
  const [simbol, kelas] = reboot ? ['rotate-cw', 'cek'] : !e.end ? (e.level === 'warning' ? ['triangle-alert', 'cek'] : ['circle-x', 'mati']) : ['circle-check', 'normal'];
  const lain = e.end && awalHari(e.end) !== awalHari(e.start);
  const rentang = reboot ? jam(e.start) : e.end ? `${jam(e.start)} to ${lain ? waktu(e.end, v.kini) : jam(e.end)}` : `${jam(e.start)}, still going on`;
  return `<li data-kunci="${esc(e.id)}"><span class="warna ${kelas}">${ikon(simbol, L === 'hp' ? 20 : 24)}</span><div><p class="kalimat">${esc(e.text)}</p><p class="label">${rentang}</p></div>${reboot ? '' : `<b class="lama">${lama((e.end ?? v.kini) - e.start)}</b>`}</li>`;
}
