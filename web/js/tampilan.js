// Turns data.json (or one moment from riwayat.json) into what the screens draw.
// Status and thresholds come from the server; nothing here decides whether a value is bad.
import { jam, lama, waktu, namaHari, tanggal, awalHari } from './format.js';

const ms = (iso) => (iso ? Date.parse(iso) : null);
const URUT = { internet: 3, down: 2, warning: 1 };
const IKON = { internet: 'wifi-off', down: 'circle-x', warning: 'triangle-alert' };

export function bacaData(mentah) {
  return {
    ...mentah,
    kini: ms(mentah.updated_at),
    sejakData: ms(mentah.data_since),
    kejadian: (mentah.activity ?? []).map((e) => ({ ...e, start: ms(e.start), end: ms(e.end) })).sort((a, b) => a.start - b.start),
    problems: (mentah.problems ?? []).map((p) => ({ ...p, since: ms(p.since) })).sort((a, b) => URUT[b.level] - URUT[a.level] || a.since - b.since),
  };
}

function kalimatStatus(masalah) {
  if (!masalah.length) return { tingkat: 'normal', ikon: 'circle-check', kalimat: 'Semua normal' };
  const atas = masalah[0].level;
  const sama = masalah.filter((p) => p.level === atas);
  const ikon = IKON[atas];
  if (atas === 'internet') return { tingkat: 'mati', ikon, kalimat: 'Internet putus' };
  if (atas === 'warning') return { tingkat: 'cek', ikon, kalimat: `${sama.length} hal perlu dicek` };
  const jenis = new Set(sama.map((p) => (p.kind === 'silent' ? 'mesin' : p.kind === 'app' ? 'aplikasi' : 'hal')));
  return { tingkat: 'mati', ikon, kalimat: `${sama.length} ${jenis.size === 1 ? [...jenis][0] : 'hal'} mati` };
}

/** Text under a problem. The phone has room for one short part. */
export function keteranganMasalah(p, kini) {
  const sejak = `Sejak ${waktu(p.since, kini)}`;
  if (p.level === 'internet') return { panjang: `${sejak}, sudah ${lama(kini - p.since)}`, pendek: `Sudah ${lama(kini - p.since)}` };
  if (p.level === 'down') return { panjang: `${sejak}, masih berlangsung`, pendek: 'Masih berlangsung' };
  const perkiraan = p.forecast ? `Perkiraan penuh ${p.forecast.days} hari lagi` : '';
  return { panjang: perkiraan ? `${perkiraan} · ${sejak}` : sejak, pendek: sejak, perkiraan };
}

export function tampilanSekarang(data, kini, basi) {
  const tailscale = Object.fromEntries((data.tailscale ?? []).map((t) => [t.id, t]));
  const perangkat = data.devices.map((d) => ({ ...d, last_seen: ms(d.last_seen), tailscale: tailscale[d.id] }));
  const status = basi
    ? { tingkat: 'basi', ikon: 'history', kalimat: `Data terakhir ${lama(kini - data.kini)} lalu`, sub: 'Mencoba lagi tiap 30 detik' }
    : { ...kalimatStatus(data.problems), sub: `Diperbarui ${lama(kini - data.kini)} lalu` };
  return susun({ data, kini, basi, status, perangkat, apps: data.apps, masalah: basi ? [] : data.problems, ringkas: data.summary, mundur: null });
}

/** The same view at an earlier moment `t`, built from the nearest 5 minute sample and the event list. */
export function tampilanMundur(data, riwayat, t, kini) {
  const aktif = data.kejadian.filter((e) => e.start <= t && (e.end ?? Infinity) > t);
  const masalah = aktif.map((e) => ({ ...e, since: e.start })).sort((a, b) => URUT[b.level] - URUT[a.level]);
  const i = riwayat ? Math.max(0, Math.round((t - ms(riwayat.start)) / (riwayat.step_s * 1000))) : -1;
  const ambil = (deret) => deret?.[i] ?? null;
  const milik = (id) => masalah.find((p) => p.target === id);

  const perangkat = data.devices.map((d) => {
    const r = riwayat?.devices[d.id];
    const dasar = { id: d.id, group: d.group, name: d.name, subtitle: d.subtitle, size: d.size, disk_label: d.disk_label, cores: d.cores, ram_bytes: d.ram_bytes, disk_bytes: d.disk_bytes, containers: d.containers, grafana_url: d.grafana_url };
    if (!r) return { ...dasar, status: 'unknown', tanpaRiwayat: !!riwayat };
    const p = milik(d.id), n = 18;
    const potong = (deret) => deret?.slice(Math.max(0, i - n), i + 1);
    return {
      ...dasar, status: p ? p.level : 'ok',
      cpu: ambil(r.cpu), ram: ambil(r.ram), disk: ambil(r.disk), temp: ambil(r.temp), uptime_s: ambil(r.uptime_s),
      ...(r.cpu ? { history: { step_s: riwayat.step_s, cpu: potong(r.cpu), ram: potong(r.ram) } } : {}),
    };
  });
  const putus = masalah.some((p) => p.level === 'internet');
  const apps = data.apps.map((a) => {
    if (!a.status) return a;
    const mati = (putus && a.scope === 'public') || masalah.some((p) => p.kind === 'app' && p.target === a.id);
    return { ...a, status: mati ? 'down' : 'ok', latency_ms: ambil(riwayat?.apps[a.id]?.latency_ms), home: undefined };
  });
  const matiMesin = new Set(masalah.filter((p) => p.kind === 'silent').map((p) => p.target)).size;
  const { machines, apps: jumlah } = data.summary;
  const ringkas = {
    machines: { up: machines.total - matiMesin, total: machines.total },
    apps: { up: jumlah.total - apps.filter((a) => a.status === 'down').length, total: jumlah.total },
  };
  const beda = Math.round((awalHari(kini) - awalHari(t)) / 864e5);
  const hari = beda === 0 ? 'hari ini' : beda === 1 ? 'kemarin' : `${namaHari(t)} ${tanggal(t)}`;
  const status = { ...kalimatStatus(masalah), sub: `Keadaan ${hari} pukul ${jam(t)}`, subPendek: `${hari[0].toUpperCase()}${hari.slice(1)} pukul ${jam(t)}` };
  return susun({ data, kini, basi: false, status, perangkat, apps, masalah, ringkas, mundur: { t, label: `${hari[0].toUpperCase()}${hari.slice(1)} ${jam(t)}`, teks: masalah[0]?.text ?? '' } });
}

function susun(v) {
  const kelompok = (g) => v.perangkat.filter((d) => d.group === g);
  const infra = kelompok('infra');
  const sakit = infra.filter((d) => d.status !== 'ok');
  const tertinggi = (k) => { const n = infra.map((d) => d[k]).filter((x) => x != null); return n.length ? Math.max(...n) : null; };
  const server = v.perangkat.find((d) => d.id === 'server');
  return {
    ...v,
    fisik: kelompok('physical'), mesin: kelompok('vm'), infra,
    infraStatus: sakit.some((d) => d.status === 'down') ? 'down' : sakit.length ? 'warning' : 'ok',
    infraNormal: infra.length - sakit.length, infraCpu: tertinggi('cpu'), infraRam: tertinggi('ram'),
    ramServer: server?.ram ?? null,
  };
}
