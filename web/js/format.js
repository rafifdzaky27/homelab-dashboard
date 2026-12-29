// All times are shown in WIB, whatever the time zone of the device.
const OFFSET = 7 * 3600e3;
const DAY = 86400e3;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wib = (ms) => new Date(ms + OFFSET);
const two = (n) => String(n).padStart(2, '0');

export const startOfDay = (ms) => Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET;
export const clock = (ms) => `${two(wib(ms).getUTCHours())}:${two(wib(ms).getUTCMinutes())}`;
export const hourOf = (ms) => wib(ms).getUTCHours();
export const dayName = (ms) => DAYS[wib(ms).getUTCDay()];
export const dayMonth = (ms) => `${wib(ms).getUTCDate()} ${MONTHS[wib(ms).getUTCMonth()]}`;
export const shortDay = (ms) => `${dayName(ms).slice(0, 3)} ${wib(ms).getUTCDate()}`;

const daysAgo = (ms, now) => Math.round((startOfDay(now) - startOfDay(ms)) / DAY);

/** "09:05", "yesterday 12:55" or "Sat 26 Dec 14:00". */
export function time(ms, now) {
  const n = daysAgo(ms, now);
  if (n === 0) return clock(ms);
  return n === 1 ? `yesterday ${clock(ms)}` : `${dayName(ms).slice(0, 3)} ${dayMonth(ms)} ${clock(ms)}`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "45 sec", "6 min", "3 hours", "17 days". */
export function duration(ms) {
  const d = Math.max(0, Math.round(ms / 1000));
  if (d < 60) return `${d} sec`;
  if (d < 3600) return `${Math.floor(d / 60)} min`;
  return d < 86400 ? plural(Math.floor(d / 3600), 'hour') : plural(Math.floor(d / 86400), 'day');
}

/** "20 hours" or "1 day 14 h". */
export function uptime(seconds) {
  const j = Math.floor(seconds / 3600);
  if (j < 1) return `${Math.max(1, Math.floor(seconds / 60))} min`;
  if (j < 24) return plural(j, 'hour');
  return j % 24 ? `${plural(Math.floor(j / 24), 'day')} ${j % 24} h` : plural(j / 24, 'day');
}

const decimal = (n, number = 1) => n.toFixed(number);
export const percent = (v) => `${Math.round(v)}%`;
export const response = (ms) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${decimal(ms / 1000)} s`);

/** Memory and disks count in steps of 1024, like the settings of the machines do: "586 MB", "2.3 GB". */
export function capacity(byte) {
  const unit = ['MB', 'GB', 'TB'];
  let n = byte / 1024 ** 2, i = 0;
  while (n >= 1000 && i < 2) { n /= 1024; i++; }
  return `${i && n < 100 ? decimal(n).replace('.0', '') : Math.round(n)} ${unit[i]}`;
}

/** "2.3 of 3.8 GB", or "586 MB of 1.4 GB" when the units differ. */
export function used(pct, total) {
  const a = capacity((pct / 100) * total), b = capacity(total);
  return `${a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a} of ${b}`;
}

export function size(byte) {
  const unit = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (byte >= 1000 && i < 4) { byte /= 1000; i++; }
  return `${i > 2 && byte < 100 ? decimal(byte) : Math.round(byte)} ${unit[i]}`;
}
