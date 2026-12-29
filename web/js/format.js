// All times are shown in WIB, whatever the time zone of the device.
const GESER = 7 * 3600e3;
const HARI = 86400e3;
const NAMA = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wib = (ms) => new Date(ms + GESER);
const dua = (n) => String(n).padStart(2, '0');

export const awalHari = (ms) => Math.floor((ms + GESER) / HARI) * HARI - GESER;
export const jam = (ms) => `${dua(wib(ms).getUTCHours())}:${dua(wib(ms).getUTCMinutes())}`;
export const jamKe = (ms) => wib(ms).getUTCHours();
export const namaHari = (ms) => NAMA[wib(ms).getUTCDay()];
export const tanggal = (ms) => `${wib(ms).getUTCDate()} ${BULAN[wib(ms).getUTCMonth()]}`;
export const hariPendek = (ms) => `${namaHari(ms).slice(0, 3)} ${wib(ms).getUTCDate()}`;

const selisihHari = (ms, kini) => Math.round((awalHari(kini) - awalHari(ms)) / HARI);

/** "09:05", "yesterday 12:55" or "Sat 26 Dec 14:00". */
export function waktu(ms, kini) {
  const n = selisihHari(ms, kini);
  if (n === 0) return jam(ms);
  return n === 1 ? `yesterday ${jam(ms)}` : `${namaHari(ms).slice(0, 3)} ${tanggal(ms)} ${jam(ms)}`;
}

const banyaknya = (n, kata) => `${n} ${kata}${n === 1 ? '' : 's'}`;

/** "45 sec", "6 min", "3 hours", "17 days". */
export function lama(ms) {
  const d = Math.max(0, Math.round(ms / 1000));
  if (d < 60) return `${d} sec`;
  if (d < 3600) return `${Math.floor(d / 60)} min`;
  return d < 86400 ? banyaknya(Math.floor(d / 3600), 'hour') : banyaknya(Math.floor(d / 86400), 'day');
}

/** "20 hours" or "1 day 14 h". */
export function menyala(detik) {
  const j = Math.floor(detik / 3600);
  if (j < 1) return `${Math.max(1, Math.floor(detik / 60))} min`;
  if (j < 24) return banyaknya(j, 'hour');
  return j % 24 ? `${banyaknya(Math.floor(j / 24), 'day')} ${j % 24} h` : banyaknya(j / 24, 'day');
}

const koma = (n, angka = 1) => n.toFixed(angka);
export const persen = (v) => `${Math.round(v)}%`;
export const respons = (ms) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${koma(ms / 1000)} s`);

/** Memory and disks count in steps of 1024, like the settings of the machines do: "586 MB", "2.3 GB". */
export function kapasitas(byte) {
  const satuan = ['MB', 'GB', 'TB'];
  let n = byte / 1024 ** 2, i = 0;
  while (n >= 1000 && i < 2) { n /= 1024; i++; }
  return `${i && n < 100 ? koma(n).replace('.0', '') : Math.round(n)} ${satuan[i]}`;
}

/** "2.3 of 3.8 GB", or "586 MB of 1.4 GB" when the units differ. */
export function terpakai(pct, total) {
  const a = kapasitas((pct / 100) * total), b = kapasitas(total);
  return `${a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a} of ${b}`;
}

export function ukuran(byte) {
  const satuan = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (byte >= 1000 && i < 4) { byte /= 1000; i++; }
  return `${i > 2 && byte < 100 ? koma(byte) : Math.round(byte)} ${satuan[i]}`;
}
