import { esc, icon } from './dom.js';
import { startOfDay, shortDay, clock, duration, dayName, dayMonth, time } from './format.js';
import { zoomTrace, dayTrace } from './charts.js';
import { statusLine, layout, summaryList } from './components.js';

const DAY = 864e5, HOUR = 3600e3;
// name column, summary column, gap, side padding, line heights (today, open, other), magnifier height
const SIZES = {
  laptop: [110, 100, 20, 24, 60, 64, 56, 100], landscape: [100, 90, 16, 20, 56, 60, 52, 84],
  portrait: [100, 84, 14, 20, 70, 72, 70, 110], phone: [74, 66, 8, 14, 50, 52, 42, 54],
};

export function activity(v, width, opened) {
  const L = layout(), U = SIZES[L];
  const all = v.loading ? [] : v.data.events;
  const today = startOfDay(v.now);
  const day = Array.from({ length: 7 }, (_, i) => {
    const start = today - i * DAY;
    return { start, i, events: all.filter((e) => e.start >= start && e.start < start + DAY) };
  });
  const expanded = opened === undefined ? day.find((h) => h.events.length)?.start : opened;
  const now = day[0].events, end = all.map((e) => e.end ?? v.now).sort((a, b) => b - a)[0];
  const running = all.some((e) => !e.end) || v.problems?.length;
  const status = v.loading || v.stale ? v.status : { level: running ? 'down' : 'normal', icon: running ? 'circle-x' : 'circle-check', sentence: now.length ? `${now.length} ${now.length === 1 ? 'event' : 'events'} today` : 'Quiet today' };
  if (!v.loading && !v.stale && v.status.level !== 'normal') Object.assign(status, { level: v.status.level, icon: v.status.icon, sentence: now.length ? status.sentence : v.status.sentence });
  const latest = v.loading ? v.status.sub : end ? `Last event ${time(end, v.now)}` : 'No events recorded yet';

  const header = L === 'phone'
    ? `<header class="header" data-key="header"><div class="identity"><p class="h1">Homelab</p><h1 class="page-title">Activity</h1><p class="updated">${esc(status.sentence)}. ${esc(latest)}.</p></div></header>`
    : `<header class="header" data-key="header"><div class="identity"><h1>Activity</h1><div class="status-row">${statusLine(status)}<p class="updated">${esc(latest)}</p></div></div>
      ${L === 'laptop' ? `<a class="glass-button back-home" href="#">${icon('arrow-left', 17)}Back to Home</a>` : ''}${summaryList(v)}</header>`;

  const lineWidth = width - 2 * U[3] - U[0] - U[1] - 2 * U[2], left = U[3] + U[0] + U[2];
  const scale = [0, 6, 12, 18].map((j) => `<span style="left:${left + (lineWidth * j) / 24}px">${String(j).padStart(2, '0')}:00</span>`).join('');
  return `${header}<section class="seven-days" data-key="seven" aria-label="Last seven days"><div class="hour-scale" aria-hidden="true">${scale}</div>${v.loading ? '' : day.map((h) => row(h, v, { L, U, width, lineWidth, left, expanded })).join('')}</section>`;
}

function row(h, v, o) {
  const { L, U } = o, n = h.events.length, open = n > 0 && h.start === o.expanded;
  const name = h.i === 0 ? 'Today' : h.i === 1 ? 'Yesterday' : L === 'phone' ? dayName(h.start).slice(0, 3) : dayName(h.start);
  const date = h.i < 2 ? shortDay(h.start) : dayMonth(h.start);
  const to = Math.min(h.start + DAY, v.now), from = Math.max(h.start, v.data.dataSince ?? h.start);
  const noData = from >= to;
  const height = open ? U[5] : h.i === 0 ? U[4] : U[6];
  const picture = dayTrace({ w: o.lineWidth, h: height, start: h.start, from, to, events: h.events, dim: h.i > 0 && !n, dot: h.i === 0 });
  const content = `<span class="day-name"><b>${name}</b><span class="label">${date}</span></span>${picture}<span class="day-summary ${n ? 'present' : ''}">${n ? `${n} ${n === 1 ? 'event' : 'events'}` : noData ? 'No data yet' : 'Quiet'}</span>`;
  const style = `style="height:${height}px"`;
  if (!n) return `<div class="day" data-key="${h.start}" ${style}>${content}</div>`;
  const button = `<button type="button" class="day" data-day="${h.start}" aria-expanded="${open}" ${style}>${content}</button>`;
  return `<div class="day-with-events ${open ? 'card expanded' : ''}" data-key="${h.start}">${button}${open ? magnifier(h, v, o) : ''}</div>`;
}

function magnifier(h, v, o) {
  const { L, U, width } = o, side = U[3], w = width - 2 * side, t = U[7];
  const from = Math.floor(h.events[0].start / HOUR) * HOUR;
  const to = Math.max(from + HOUR, Math.ceil((h.events.at(-1).start + 1) / HOUR) * HOUR);
  const X = (ms) => o.left + ((ms - h.start) / DAY) * o.lineWidth, a = X(from), b = X(to);
  const rise = L === 'laptop' || L === 'portrait' ? 6 : 0;
  const funnel = `<svg class="funnel" width="${width}" height="38" viewBox="0 -8 ${width} 38" aria-hidden="true"><path d="M${a} ${rise ? 0 : -8}V${rise}L${side} 30H${width - side}L${b} ${rise}V${rise ? 0 : -8}" fill="#FFFFFF0D" stroke="#FFFFFF80"/></svg>`;
  const axis = [from, (from + to) / 2, to].map((x) => `<span>${clock(x)}</span>`).join('');
  const sideBySide = (L === 'laptop' || L === 'landscape') && h.events.length <= 3;
  const ordered = sideBySide ? h.events : [...h.events].reverse();
  let thread = '';
  if (sideBySide) {
    const n = ordered.length, cardWidth = (w - 16 * (n - 1)) / n;
    thread = `<svg class="thread" width="${width}" height="26" viewBox="0 0 ${width} 26" aria-hidden="true">${ordered.map((e, i) => {
      const x = side + ((e.start - from) / (to - from)) * w, y = side + i * (cardWidth + 16) + cardWidth / 2;
      return `<path d="M${x.toFixed(1)} 0v${i % 2 ? 16 : 8}H${y.toFixed(1)}V26" fill="none" stroke="#FFFFFF80"/>`;
    }).join('')}</svg>`;
  }
  return `<div class="magnifier">${funnel}<div class="bed" style="height:${t}px">${zoomTrace({ w, h: t, from, to, events: h.events })}</div><div class="large-axis">${axis}</div></div>${thread}
    <ul class="events ${sideBySide ? 'sideBySide' : ''}">${ordered.map((e) => one(e, v, L)).join('')}</ul>`;
}

function one(e, v, L) {
  const reboot = e.kind === 'reboot';
  const [symbol, cls] = reboot ? ['rotate-cw', 'warning'] : !e.end ? (e.level === 'warning' ? ['triangle-alert', 'warning'] : ['circle-x', 'down']) : ['circle-check', 'normal'];
  const other = e.end && startOfDay(e.end) !== startOfDay(e.start);
  const range = reboot ? clock(e.start) : e.end ? `${clock(e.start)} to ${other ? time(e.end, v.now) : clock(e.end)}` : `${clock(e.start)}, still going on`;
  return `<li data-key="${esc(e.id)}"><span class="color ${cls}">${icon(symbol, L === 'phone' ? 20 : 24)}</span><div><p class="sentence">${esc(e.text)}</p><p class="label">${range}</p></div>${reboot ? '' : `<b class="duration">${duration((e.end ?? v.now) - e.start)}</b>`}</li>`;
}
