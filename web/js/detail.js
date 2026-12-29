import { esc, ikon } from './dom.js';
import { jam, kapasitas, lama, menyala, persen, respons, terpakai, ukuran } from './format.js';
import { grafikRinci } from './grafik.js';
import { barisMesin, ikonBenda, layar, lencana, nilai, statusTampil, tautLuar } from './komponen.js';
import { keteranganMasalah } from './tampilan.js';


export function detail(jenis, id, v, riwayat, lebar) {
  if (jenis === 'aplikasi') { const a = v.apps.find((x) => x.id === id && x.status); return a && detailAplikasi(a, v, riwayat, lebar); }
  if (id === 'infra') return detailInfra(v);
  const d = v.perangkat.find((x) => x.id === id);
  return d && detailMesin(d, v, lebar);
}

const kepala = (id, nama, sub, status) => `<div class="pegangan" id="pegangan" data-kunci="pegangan"><i></i></div><header class="kepala-detail" data-kunci="kepala"><span class="ikon-detail">${ikonBenda(id)}</span>
  <div class="nama-detail"><h2 id="judul-detail">${esc(nama)}</h2><p class="label">${esc(sub)}</p></div>${status ? lencana(status) : ''}
  <button type="button" class="tutup" id="tutup" aria-label="Close">${ikon('x', 20)}</button></header>`;
const pil = (label, v, f, kelas = '') => (v == null ? '' : `<p class="pil ${kelas}"><span class="label">${label}</span>${nilai(v, f)}</p>`);
const pilDisk = (d) => {
  const label = d.disk_label ?? (d.id === 'mybook' ? 'Used' : 'Disk');
  if (d.disk == null || !d.disk_bytes) return pil(label, d.disk);
  return `<p class="pil lebar"><span class="label">${label}</span><span class="rincian"><span class="label">${terpakai(d.disk, d.disk_bytes)}</span>${nilai(d.disk)}</span></p>`;
};
const pilTeks = (label, teks) => (teks ? `<p class="pil"><span class="label">${label}</span><span class="angka">${esc(teks)}</span></p>` : '');
const tombol = (url, teks, kelas) => (url ? `<a class="aksi ${kelas}" href="${esc(url)}" ${tautLuar}>${esc(teks)}${ikon('arrow-up-right', 17)}</a>` : '');

function masalahMesin(d, v) {
  return (v.masalah ?? []).filter((p) => p.target === d.id).map((p) => {
    const cek = p.level === 'warning';
    return `<div class="penjelasan ${cek ? 'cek' : ''}">${ikon(cek ? 'triangle-alert' : 'circle-x', 20)}<div><p class="kalimat">${esc(p.text)}</p><p class="label">${esc(keteranganMasalah(p, v.kini).panjang)}</p></div></div>`;
  }).join('');
}

function grafik(nama, d, kunci, v, lebar) {
  const deret = d.history?.[kunci];
  if (!deret) return '';
  const akhir = v.mundur?.t ?? v.data.kini, awal = akhir - deret.length * d.history.step_s * 1000;
  const g = grafikRinci({ nilai: deret, w: lebar, h: ({ hp: 108 }[layar()] ?? 142) - (d.container_ram && layar() !== 'tegak' ? { hp: 10 }[layar()] ?? 18 : 0), awal, akhir, satuan: persen });
  const rinci = kunci === 'cpu' ? d.cores && `${d.cores} ${d.cores === 1 ? 'core' : 'cores'}` : d.ram != null && d.ram_bytes && terpakai(d.ram, d.ram_bytes);
  return `<section class="grafik" data-kunci="${kunci}"><p class="kepala-grafik"><span>${nama}${rinci ? `<span class="label">${rinci}</span>` : ''}</span><b class="angka">${d[kunci] == null ? '–' : persen(d[kunci])}</b></p>${g}</section>`;
}

function detailMesin(d, v, lebar) {
  const s = d.tanpaRiwayat ? 'unknown' : statusTampil(d, v), t = d.tailscale;
  const apps = v.apps.filter((a) => a.host === d.id);
  const container = d.container_ram?.length ? containerRam(d) : '';
  const fakta = [
    pilDisk(d), pil('Temp', d.temp, (x) => `${Math.round(x)} °C`), pil('Uptime', d.uptime_s, menyala),
    d.last_seen && d.status === 'offline' ? pilTeks('Last seen', `${lama(v.kini - d.last_seen)} ago`) : '',
    t && !v.mundur ? pilTeks('System', t.os) + pilTeks('Path', { relay: 'Relayed', direct: 'Direct' }[t.path]) + pil('Sent', t.rx_bytes, ukuran) + pil('Received', t.tx_bytes, ukuran) : '',
  ].join('');
  const kosong = d.tanpaRiwayat ? '<p class="tak-ada">The history of this device is not kept</p>' : !fakta && !d.history ? '<p class="tak-ada">No data yet</p>' : '';
  const kiri = grafik('CPU', d, 'cpu', v, lebar) + grafik('RAM', d, 'ram', v, lebar);
  const buka = apps.length === 1 ? tombol(apps[0].url, 'Open app', 'utama') : apps.map((a) => tombol(a.url, `Open ${a.name}`, 'utama')).join('');
  const aksi = buka + tombol(d.grafana_url, 'Open in Grafana', '');
  return bingkai(kepala(d.id, d.name, d.containers ? `${d.containers} ${d.containers === 1 ? 'container' : 'containers'}` : d.subtitle ?? (d.group === 'infra' ? 'Infrastructure' : 'Machine'), d.id === 'mybook' && s === 'ok' ? '' : s),
    kiri, `${masalahMesin(d, v)}${fakta ? `<div class="kisi-pil">${fakta}</div>` : ''}${container}${kosong}`, aksi, 'mesin');
}

function containerRam(d) {
  const lima = d.container_ram.slice(0, 5), penuh = Math.max(1, Math.ceil((lima[0].pct + 0.01) / 5) * 5);
  return `<section class="container-ram"><p class="judul-kecil"><b>RAM by container</b><span class="label">${lima.length < d.containers ? `top ${lima.length} of ${d.containers}` : `${lima.length} in total`}</span></p>
    <ul>${lima.map((c) => `<li><span>${esc(c.name)}</span><div class="bilah"><i style="width:${((c.pct / penuh) * 100).toFixed(1)}%"></i></div>${d.ram_bytes ? `<b>${kapasitas((c.pct / 100) * d.ram_bytes)}</b>` : ''}${nilai(c.pct)}</li>`).join('')}</ul></section>`;
}

function detailInfra(v) {
  const s = v.basi ? 'unknown' : v.infraStatus;
  return bingkai(kepala('infra', 'Infrastructure', `${v.infraNormal} of ${v.infra.length} normal`, s), '',
    `<div class="daftar-terkait">${v.infra.map((d) => barisMesin(d, v)).join('')}</div>`, '', 'infra');
}

function detailAplikasi(a, v, riwayat, lebar) {
  const s = v.basi ? 'unknown' : a.status, mesin = v.perangkat.find((d) => d.id === a.host);
  let batang = [], langkah, akhir, gagal = [];
  if (riwayat && v.mundur) {
    const deret = riwayat.apps[a.id]?.latency_ms ?? [], i = Math.round((v.mundur.t - Date.parse(riwayat.start)) / (riwayat.step_s * 1000));
    batang = deret.slice(Math.max(0, i - 47), i + 1); langkah = riwayat.step_s; akhir = v.mundur.t;
  } else if (riwayat) {
    const c = riwayat.checks.apps[a.id];
    batang = c?.latency_ms ?? []; gagal = c?.failures ?? []; langkah = riwayat.checks.step_s; akhir = Date.parse(riwayat.checks.end);
  }
  const berhasil = batang.filter((x) => x != null);
  const rata = berhasil.length ? berhasil.reduce((x, y) => x + y) / berhasil.length : null;
  const kiri = batang.length ? responsBatang({ batang, langkah, akhir, gagal, kini: a.latency_ms, batas: v.data.down_after_s, lebar }) : `<p class="tak-ada">${riwayat ? 'No checks recorded yet' : 'Loading the checks'}</p>`;
  const rumah = a.home && !v.mundur ? pil('From outside', a.latency_ms, respons) + pil('From home', a.home.latency_ms, respons) : '';
  const kanan = `<div class="kisi-pil tinggi">${batang.length ? pilTeks('Answered', `${berhasil.length} of ${batang.length}`) : ''}${pil('Average', rata, respons)}${rumah}</div>
    ${mesin ? `<section class="berjalan"><b class="judul-kecil">Runs on this machine</b><div class="daftar-terkait satu">${barisMesin(mesin, v)}${ikon('chevron-right', 18)}</div></section>` : ''}`;
  return bingkai(kepala(a.id, a.name, a.scope === 'public' ? 'Public site' : 'Only from home', s), kiri, kanan,
    tombol(a.url, 'Open app', 'utama') + tombol(mesin?.grafana_url, 'Open in Grafana', ''), 'aplikasi');
}

function responsBatang({ batang, langkah, akhir, gagal, kini, batas, lebar }) {
  const maks = Math.max(...batang.filter((x) => x != null), 1), penuh = maks * 1.1, n = batang.length;
  const puncak = batang.indexOf(maks), awal = akhir - n * langkah * 1000, pusat = (i) => ((i + 0.5) / n) * 100;
  const isi = batang.map((x, i) => `<i class="${x == null ? 'gagal' : i === n - 1 ? 'kini' : ''}" style="height:${x == null ? 100 : ((x / penuh) * 100).toFixed(1)}%"></i>`).join('');
  const tanda = batang.map((x, i) => (x == null ? `<span class="silang" style="left:${pusat(i)}%">${ikon('x', 18)}</span>` : '')).join('');
  const f = gagal.at(-1), posisi = batang.lastIndexOf(null);
  const jelas = f ? `<div class="penjelasan">${ikon('circle-x', 20)}<div><p class="kalimat">No answer at ${jam(Date.parse(f.at))} for ${lama(f.duration_s * 1000)}</p><p class="label">${f.duration_s < batas ? `Counts as down after ${lama(batas * 1000)}` : 'Counted as down'}</p></div></div>` : '';
  const labelPuncak = `<span class="puncak" style="left:clamp(30px, ${pusat(puncak)}%, calc(100% - 30px));bottom:${((maks / penuh) * 100).toFixed(1)}%">${respons(maks)}</span>`;
  return `<section class="respons" data-kunci="respons"><div class="kepala-respons"><div><b>Response time</b><p class="label">Last ${lama(n * langkah * 1000)}, one bar is ${langkah / 60} min</p></div><b class="besar angka">${kini == null ? '–' : respons(kini)}</b></div>
    <div class="bidang-batang ${f ? 'bertali' : ''}"><div class="batang">${isi}${tanda}${labelPuncak}</div><div class="sumbu-besar">${[awal, (awal + akhir) / 2, akhir].map((t) => `<span>${jam(t)}</span>`).join('')}</div>${f && posisi >= 0 ? `<i class="tali-gagal" style="left:${pusat(posisi)}%"></i>` : ''}</div>${jelas}</section>`;
}

const bingkai = (atas, kiri, kanan, aksi, jenis) => `${atas}<div class="badan badan-${jenis} ${kiri ? '' : 'tunggal'}" data-kunci="badan">${kiri ? `<div class="kolom-kiri">${kiri}</div>` : ''}<div class="kolom-kanan">${kanan}${aksi ? `<div class="aksi-baris">${aksi}</div>` : ''}</div></div>`;
