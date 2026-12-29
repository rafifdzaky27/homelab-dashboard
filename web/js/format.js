// All times are shown in WIB, whatever the time zone of the device.
const GESER = 7 * 3600e3;
const HARI = 86400e3;
const NAMA = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const wib = (ms) => new Date(ms + GESER);
const dua = (n) => String(n).padStart(2, '0');

export const awalHari = (ms) => Math.floor((ms + GESER) / HARI) * HARI - GESER;
export const jam = (ms) => `${dua(wib(ms).getUTCHours())}.${dua(wib(ms).getUTCMinutes())}`;
export const jamKe = (ms) => wib(ms).getUTCHours();
export const namaHari = (ms) => NAMA[wib(ms).getUTCDay()];
export const tanggal = (ms) => `${wib(ms).getUTCDate()} ${BULAN[wib(ms).getUTCMonth()]}`;
export const hariPendek = (ms) => `${namaHari(ms).slice(0, 3)} ${wib(ms).getUTCDate()}`;

const selisihHari = (ms, kini) => Math.round((awalHari(kini) - awalHari(ms)) / HARI);

/** "09.05", "kemarin 12.55" or "Sab 26 Des 14.00". */
export function waktu(ms, kini) {
  const n = selisihHari(ms, kini);
  if (n === 0) return jam(ms);
  return n === 1 ? `kemarin ${jam(ms)}` : `${namaHari(ms).slice(0, 3)} ${tanggal(ms)} ${jam(ms)}`;
}

/** "45 detik", "6 menit", "3 jam", "17 hari". */
export function lama(ms) {
  const d = Math.max(0, Math.round(ms / 1000));
  if (d < 60) return `${d} detik`;
  if (d < 3600) return `${Math.floor(d / 60)} menit`;
  return d < 86400 ? `${Math.floor(d / 3600)} jam` : `${Math.floor(d / 86400)} hari`;
}

/** "20 jam" or "1 hari 14 jam". */
export function menyala(detik) {
  const j = Math.floor(detik / 3600);
  if (j < 1) return `${Math.max(1, Math.floor(detik / 60))} menit`;
  if (j < 24) return `${j} jam`;
  return j % 24 ? `${Math.floor(j / 24)} hari ${j % 24} jam` : `${j / 24} hari`;
}

const koma = (n, angka = 1) => n.toFixed(angka).replace('.', ',');
export const persen = (v) => `${Math.round(v)}%`;
export const respons = (ms) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${koma(ms / 1000)} dtk`);

/** Memory and disks count in steps of 1024, like the settings of the machines do: "586 MB", "2,3 GB". */
export function kapasitas(byte) {
  const satuan = ['MB', 'GB', 'TB'];
  let n = byte / 1024 ** 2, i = 0;
  while (n >= 1000 && i < 2) { n /= 1024; i++; }
  return `${i && n < 100 ? koma(n).replace(',0', '') : Math.round(n)} ${satuan[i]}`;
}

/** "2,3 dari 3,8 GB", or "586 MB dari 1,4 GB" when the units differ. */
export function terpakai(pct, total) {
  const a = kapasitas((pct / 100) * total), b = kapasitas(total);
  return `${a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a} dari ${b}`;
}

export function ukuran(byte) {
  const satuan = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (byte >= 1000 && i < 4) { byte /= 1000; i++; }
  return `${i > 2 && byte < 100 ? koma(byte) : Math.round(byte)} ${satuan[i]}`;
}
