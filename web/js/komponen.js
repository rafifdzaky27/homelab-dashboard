import { esc, ikon } from './dom.js';
import { persen } from './format.js';
import { grafikMini } from './grafik.js';

/** Which of the four designed layouts applies. The same widths are used in css/gaya.css. */
export function layar() {
  const w = innerWidth;
  return w < 700 ? 'hp' : w < 1024 ? 'tegak' : w < 1320 ? 'mendatar' : 'laptop';
}

// Symbols are Lucide names, logos are files in aset/ikon.
const IKON = {
  nuvio: ['nuvio'], pitwall: ['pitwall'], gym: ['opengym'], opengym: ['opengym'], paper: ['wartafajar'], wartafajar: ['wartafajar'], epigraph: ['epigraph'], portfolio: ['portfolio'],
  server: 'server', laptop: 'laptop', mybook: 'hard-drive', proxy: 'globe', wireguard: 'globe', monitoring: 'activity', infra: 'server',
  jellyfin: ['jellyfin'], arr: ['radarr', 'sonarr'], claude: ['claude'], radarr: ['radarr'], sonarr: ['sonarr'], dispatcharr: ['dispatcharr'],
  adguard: ['adguard'], pihole: ['pihole'], proxmox: ['proxmox'], grafana: ['grafana'], tailscale: ['tailscale'], cloudflare: ['cloudflare'],
};

export function ikonBenda(id, kelas = '') {
  const i = IKON[id] ?? 'server';
  if (typeof i === 'string') return `<span class="benda simbol ${kelas}">${ikon(i, 24)}</span>`;
  return i.map((n) => `<span class="benda logo ${kelas}"><img src="aset/ikon/${n}.webp" alt="" decoding="async"></span>`).join('');
}

export const STATUS = {
  ok: { teks: 'Normal', ikon: 'circle-check', kelas: 'normal' },
  online: { teks: 'Online', ikon: 'circle-check', kelas: 'normal' },
  warning: { teks: 'Perlu dicek', ikon: 'triangle-alert', kelas: 'cek' },
  down: { teks: 'Mati', ikon: 'circle-x', kelas: 'mati' },
  offline: { teks: 'Offline', ikon: 'moon', kelas: 'offline' },
  unknown: { teks: 'Tidak diketahui', ikon: 'circle-question-mark', kelas: 'offline' },
};
export const statusTampil = (d, v) => (v.basi ? 'unknown' : d.status ?? 'unknown');

export const lencana = (status, kelas = '') => {
  const s = STATUS[status];
  return `<span class="lencana ${s.kelas} ${kelas}">${ikon(s.ikon, 16)}${s.teks}</span>`;
};
export const titik = (status) => {
  const s = STATUS[status];
  return `<span class="titik ${s.kelas}">${s.kelas === 'normal' ? '<i></i>' : ikon(s.ikon, 14)}</span>`;
};

/** Placeholder bar with the size the design gives it, inside a normal line of text. */
export const kerangka = (w, h = 10) => {
  const batang = `<span class="kerangka" style="width:${w}px;height:${h}px${h === 28 ? ';border-radius:14px' : ''}"></span>`;
  return h > 16 ? batang : `<span class="kk ${h > 13 ? 'besar' : h > 11 ? 'sedang' : ''}">${batang}</span>`;
};

export const nilai = (v, format = persen) => `<span class="angka">${v == null ? '–' : esc(format(v))}</span>`;

export function metrik(label, v, deret, tinggi) {
  return `<div class="metrik"><p class="baris"><span class="label">${label}</span>${nilai(v)}</p>${grafikMini(deret, tinggi)}</div>`;
}

export const tautLuar = 'target="_blank" rel="noopener"';

export function ringkasan(v) {
  const isi = v.memuat
    ? [['server', kerangka(57, 16), kerangka(40)], ['layout-grid', kerangka(55, 16), kerangka(50)], ['memory-stick', kerangka(51, 16), kerangka(78)]]
    : [['server', nilai(v.ringkas.machines, (m) => `${m.up}/${m.total}`), 'mesin'], ['layout-grid', nilai(v.ringkas.apps, (m) => `${m.up}/${m.total}`), 'aplikasi'], ['memory-stick', nilai(v.ramServer), 'RAM server']];
  return `<ul class="ringkas" data-kunci="ringkas">${isi.map(([i, a, b]) => `<li>${ikon(i, 26)}<p><b>${a}</b><span class="label">${b}</span></p></li>`).join('')}</ul>`;
}

export function barisStatus(s) {
  return `<p class="status ${s.tingkat}">${ikon(s.ikon, 28)}<span>${esc(s.kalimat)}</span></p>`;
}

/** Machine as a list row, on the phone and inside the detail panel. */
export function barisMesin(d, v) {
  const s = statusTampil(d, v);
  const masalah = s === 'ok' ? '' : `<span class="baris-masalah ${STATUS[s].kelas}">${titik(s)}${STATUS[s].teks}</span>`;
  return `<a class="baris-mesin ${v.basi || s === 'ok' ? '' : STATUS[s].kelas}" href="#mesin/${d.id}" data-kunci="${d.id}"><span class="ikon-mesin">${ikonBenda(d.id)}</span>
    <span class="nama-mesin"><span class="nama">${esc(d.name)}</span>${v.basi ? '' : masalah}</span>
    <span class="kolom"><span class="label">CPU</span>${nilai(d.cpu)}</span><span class="kolom"><span class="label">RAM</span>${nilai(d.ram)}</span></a>`;
}
