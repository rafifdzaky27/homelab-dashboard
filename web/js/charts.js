import { clock, hourOf } from './format.js';

const MINUTE = 60e3;
const DAY = 1440;
const svg = (w, h, content, cls = '') => `<svg class="picture ${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${content}</svg>`;
const line = (d, color = 'currentColor', other = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${other}/>`;

/** How hard an event shakes the line: a dead machine shakes high, a reboot or warning low. */
const strength = (e) => (e.level === 'warning' ? 0.45 : 1);

/** A calm wave plus one decaying shake per event. `ev` holds [x, strength]. */
function wave(mid, ev, { height, tau, k, calm = 1 }) {
  return (x) => {
    let v = (Math.sin(x * 0.31) * 0.35 + Math.sin(x * 0.113 + 2) * 0.45) * calm;
    for (const [a, p] of ev) {
      const d = x - a;
      if (d > -2) v += p * height * Math.exp(-Math.max(0, d) / tau) * Math.sin((d + 2) * k);
    }
    return mid - v;
  };
}

function walk(a, b, f, limit) {
  let d = '';
  for (let x = a; x <= b + 0.01; x += 0.75) d += `${d ? 'L' : 'M'}${x.toFixed(2)} ${Math.max(2, Math.min(limit - 1, f(x))).toFixed(2)}`;
  return d;
}

/**
 * The 24 hour line under the header.
 * state: normal, problems, disconnected, stale or loading. `position` is the rewound time in ms, or null.
 */
export function trace({ w, h: H, now, events, state, problemStart, position = null, label = true, labelSize = 14, emptyRight = 0, emptyLeft = 0 }) {
  const h = label ? H - 24 : H, mid = h * 0.6, x1 = w - 11, start = now - DAY * MINUTE;
  const X = (ms) => 1 + ((ms - start) / (DAY * MINUTE)) * (x1 - 1);
  const small = w < 500;
  const ev = events.map((e) => [X(e.start), strength(e)]).filter(([x]) => x > -40);
  const y = wave(mid, ev, { height: h * 0.4, tau: small ? 3.4 : 7, k: small ? 1.55 : 0.9 });
  let content = '';

  if (label) {
    for (let t = Math.ceil(start / 3600e3) * 3600e3; t <= now; t += 3600e3) {
      const x = X(t), large = hourOf(t) % 6 === 0;
      content += `<rect x="${x.toFixed(2)}" y="${h - (large ? 8 : 4)}" width="1" height="${large ? 8 : 4}" fill="#fff" fill-opacity="${large ? 0.69 : 0.35}"/>`;
      const near = position !== null && Math.abs(x - X(position)) < labelSize * 7.5;
      const right = position === null ? (small ? 90 : 120) : emptyRight;
      if (large && x > Math.max(16, emptyLeft) && x < w - right && !near) content += `<text x="${x.toFixed(2)}" y="${h + 5 + labelSize}" text-anchor="middle" class="trace-text" font-size="${labelSize}">${clock(t)}</text>`;
    }
    if (position === null) content += `<text x="${w}" y="${h + 5 + labelSize}" text-anchor="end" class="trace-text" font-size="${labelSize}">Now</text>`;
  }
  if (state === 'loading') return svg(w, H, content + line(`M1 ${mid}H${x1}`, '#FFFFFF73', 'stroke-dasharray="2 8"'));
  if (position !== null) {
    const p = X(position);
    return svg(w, H, `${content}${line(walk(p, x1, y, h), '#FFFFFF73')}${line(walk(1, p, y, h))}<rect x="${p - 1}" y="0" width="2" height="${h}" fill="#fff"/>`);
  }

  const active = Math.max(small ? 46 : 58, x1 - X(problemStart ?? now));
  const begin = state === 'problems' || state === 'disconnected' ? Math.max(1, x1 - active) : state === 'stale' ? x1 - (small ? 44 : 64) : x1;
  content += line(walk(1, begin, y, h));
  if (state === 'problems') {
    const shake = (x) => {
      const d = x - begin;
      return mid - Math.min(1, d / 6) * h * 0.44 * (0.45 + 0.55 * Math.exp(-d / 26)) * Math.sin(d * (small ? 0.95 : 0.72));
    };
    content += line(walk(begin, x1, shake, h), 'var(--problem-color)');
  }
  if (state === 'disconnected') {
    content += line(`M${begin + 6} ${mid - 5}l10 10m0 -10l-10 10`, 'var(--problem-color)', 'style="stroke-width:2.5"');
    content += line(`M${begin + 24} ${mid}H${x1 - 14}`, 'var(--problem-color)', 'stroke-dasharray="1 7"');
  }
  if (state === 'stale') {
    content += line(`M${begin + 8} ${mid}H${x1 - 8}`, 'var(--status-offline)', 'stroke-dasharray="1 7"');
    content += `<circle cx="${begin}" cy="${y(begin).toFixed(2)}" r="4" fill="var(--status-offline)"/>`;
  }
  return svg(w, H, content);
}

/** One day in Aktivitas. `from` and `to` limit the part that has data. */
export function dayTrace({ w, h, start, from, to, events, dim, dot }) {
  const X = (ms) => ((ms - start) / (DAY * MINUTE)) * w;
  const small = w < 500, mid = h / 2;
  const y = wave(mid, events.map((e) => [X(e.start), strength(e)]), { height: h * 0.37, tau: small ? 3.4 : 7, k: small ? 1.55 : 0.9, calm: 0 });
  const gentle = (x) => y(x) - Math.sin(x * 0.045 + start / 864e5) * 0.7 - Math.sin(x * 0.017) * 0.5;
  let content = [6, 12, 18].map((j) => `<rect x="${(w * j) / 24}" y="${mid - 4}" width="1" height="8" fill="#fff" fill-opacity=".35"/>`).join('');
  const a = Math.max(1, X(from)), b = Math.min(w - 1, X(to));
  if (b > a) content += line(walk(a, b, gentle, h), dim ? '#FFFFFFBF' : '#fff');
  if (dot) content += `<circle cx="${b}" cy="${gentle(b).toFixed(2)}" r="4" fill="#fff"/>`;
  return svg(w, h, content);
}

export function zoomTrace({ w, h, from, to, events }) {
  const X = (ms) => ((ms - from) / (to - from)) * w;
  const small = w < 500;
  const f = wave(h / 2, events.map((e) => [X(e.start), strength(e)]), { height: h * 0.44, tau: small ? 5.5 : 12, k: small ? 0.8 : 0.42, calm: 0.8 });
  return svg(w, h, line(walk(1, w - 1, f, h), '#fff'));
}

function smooth(points) {
  let d = `M${points[0].map((n) => n.toFixed(1)).join(' ')}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i], x = ((p[0] + q[0]) / 2).toFixed(1);
    d += `C${x} ${p[1].toFixed(1)} ${x} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
  }
  return d;
}

/** Splits a series at its gaps, so missing data is a break in the line and never a guess. */
function pieces(value) {
  const hasil = [[]];
  value.forEach((v, i) => (v == null ? hasil.push([]) : hasil.at(-1).push([i, v])));
  return hasil.filter((p) => p.length > 1);
}

/** Small line on a card. The shape is stretched by CSS, the end dot is HTML so it stays round. */
export function miniChart(value, height) {
  if (!value?.some((v) => v != null)) return '<div class="mini empty"></div>';
  const N = 34, r = 3;
  const v = Array.from({ length: N }, (_, i) => {
    const section = value.slice(Math.floor((i * value.length) / N), Math.max(Math.floor((i * value.length) / N) + 1, Math.floor(((i + 1) * value.length) / N))).filter((x) => x != null);
    return section.length ? section.reduce((a, b) => a + b) / section.length : null;
  });
  const present = v.filter((x) => x != null), mean = present.reduce((a, b) => a + b) / present.length;
  const m = Math.max(...present.map((x) => Math.abs(x - mean))) || 1, g = Math.min(1, m / 14), room = height / 2 - r - 1;
  const mid = height / 2 + ((50 - mean) / 50) * room * (1 - g) * 0.55, amp = room * (0.18 + 0.82 * g);
  const Y = (x) => Math.max(r, Math.min(height - r, mid - ((x - mean) / m) * amp));
  const d = pieces(v).map((p) => smooth(p.map(([i, x]) => [(i / (N - 1)) * 100, Y(x)]))).join('');
  const end = v.at(-1);
  return `<div class="mini"><svg viewBox="0 0 100 ${height}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${end == null ? '' : `<i style="top:${(Y(end) - r).toFixed(1)}px"></i>`}</div>`;
}

/** Detail chart with its highest and lowest point marked. */
export function detailChart({ value, w, h, start, end, unit }) {
  const x1 = w - 5, top = 22, bottom = h - 22, n = value.length;
  const present = value.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (present.length < 2) return '<p class="no-data">No data for this period yet</p>';
  const max = present.reduce((a, b) => (b[1] > a[1] ? b : a)), min = present.reduce((a, b) => (b[1] < a[1] ? b : a));
  // A nearly flat series stays nearly flat instead of being blown up to full height.
  const padding = Math.max(0, 4 - (max[1] - min[1])) / 2, lo = min[1] - padding, hi = max[1] + padding;
  const X = (i) => 1 + (i / (n - 1)) * (x1 - 1), Y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  let content = [0, 1, 2, 3].map((i) => `<rect x="${1 + ((x1 - 2) * i) / 3}" y="${h - 5}" width="1" height="5" fill="#fff" fill-opacity=".5"/>`).join('');
  content += pieces(value).map((p) => line(p.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(''))).join('');
  const [ia, va] = present.at(-1);
  content += `<circle cx="${X(ia)}" cy="${Y(va)}" r="4" fill="#fff"/>`;
  let label = '';
  if (max[1] - min[1] >= 1) {
    for (const [[i, v], name, dy] of [[max, 'Highest', -25], [min, 'Lowest', 9]]) {
      content += `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="var(--background-dark)" stroke="#fff" stroke-width="2"/>`;
      label += `<span class="mark" style="left:${Math.max(48, Math.min(w - 48, X(i))).toFixed(1)}px;top:${(Y(v) + dy).toFixed(1)}px">${name} ${unit(v)}</span>`;
    }
  }
  const axis = [0, 1, 2, 3].map((i) => `<span style="left:${1 + ((x1 - 2) * i) / 3}px">${clock(start + ((end - start) * i) / 3)}</span>`).join('');
  return `<div class="plot" style="height:${h + 20}px">${svg(w, h, content)}${label}<div class="axis">${axis}</div></div>`;
}

/** Real disk history, then a dotted line to the moment the disk is full. */
export function forecastChart(disk) {
  if (!disk || disk.length < 2) return '';
  const lo = Math.min(...disk), Y = (v) => 38 - ((v - lo) / (100 - lo)) * 31.5;
  const points = disk.map((v, i) => [1 + (i / (disk.length - 1)) * 59, Y(v)]), [x, y] = points.at(-1);
  return `<svg class="forecast" width="96" height="48" viewBox="0 0 96 48" aria-hidden="true"><path d="M0 6.5H96" stroke="#fff" stroke-opacity=".55"/>${line(smooth(points), '#fff')}${line(`M${x + 5} ${y - 1.5}L85 8.5`, 'var(--problem-color)', 'stroke-dasharray="2 5"')}<circle cx="${x}" cy="${y}" r="3" fill="#fff"/><circle cx="89.5" cy="6.5" r="4.5" fill="var(--background-dark)" stroke="var(--problem-color)" stroke-width="2"/></svg>`;
}
