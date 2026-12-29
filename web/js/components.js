import { esc, icon } from './dom.js';
import { percent } from './format.js';
import { miniChart } from './charts.js';

/** Which of the four designed layouts applies. The same widths are used in css/style.css. */
export function layout() {
  const w = innerWidth;
  return w < 700 ? 'phone' : w < 1024 ? 'portrait' : w < 1320 ? 'landscape' : 'laptop';
}

// Symbols are Lucide names, logos are files in assets/icon.
const ICONS = {
  nuvio: ['nuvio'], pitwall: ['pitwall'], gym: ['opengym'], opengym: ['opengym'], paper: ['wartafajar'], wartafajar: ['wartafajar'], epigraph: ['epigraph'], portfolio: ['portfolio'],
  server: 'server', laptop: 'laptop', mybook: 'hard-drive', proxy: 'globe', wireguard: 'globe', monitoring: 'activity', infra: 'server',
  jellyfin: ['jellyfin'], arr: ['radarr', 'sonarr'], claude: ['claude'], radarr: ['radarr'], sonarr: ['sonarr'], dispatcharr: ['dispatcharr'],
  adguard: ['adguard'], pihole: ['pihole'], proxmox: ['proxmox'], grafana: ['grafana'], tailscale: ['tailscale'], cloudflare: ['cloudflare'],
};

export function itemIcon(id, cls = '') {
  const i = ICONS[id] ?? 'server';
  if (typeof i === 'string') return `<span class="item symbol ${cls}">${icon(i, 24)}</span>`;
  return i.map((n) => `<span class="item logo ${cls}"><img src="assets/icons/${n}.webp" alt="" decoding="async"></span>`).join('');
}

export const STATUS = {
  ok: { text: 'Normal', icon: 'circle-check', cls: 'normal' },
  online: { text: 'Online', icon: 'circle-check', cls: 'normal' },
  warning: { text: 'To check', icon: 'triangle-alert', cls: 'warning' },
  down: { text: 'Down', icon: 'circle-x', cls: 'down' },
  offline: { text: 'Offline', icon: 'moon', cls: 'offline' },
  unknown: { text: 'Unknown', icon: 'circle-question-mark', cls: 'offline' },
};
export const shownStatus = (d, v) => (v.stale ? 'unknown' : d.status ?? 'unknown');

export const badge = (status, cls = '') => {
  const s = STATUS[status];
  return `<span class="badge ${s.cls} ${cls}">${icon(s.icon, 16)}${s.text}</span>`;
};
export const dot = (status) => {
  const s = STATUS[status];
  return `<span class="dot ${s.cls}">${s.cls === 'normal' ? '<i></i>' : icon(s.icon, 14)}</span>`;
};

/** Placeholder bar with the size the design gives it, inside a normal line of text. */
export const skeleton = (w, h = 10) => {
  const bars = `<span class="skeleton" style="width:${w}px;height:${h}px${h === 28 ? ';border-radius:14px' : ''}"></span>`;
  return h > 16 ? bars : `<span class="skeleton-line ${h > 13 ? 'large' : h > 11 ? 'medium' : ''}">${bars}</span>`;
};

export const value = (v, format = percent) => `<span class="number">${v == null ? '–' : esc(format(v))}</span>`;

export function metric(label, v, series, height) {
  return `<div class="metric"><p class="row"><span class="label">${label}</span>${value(v)}</p>${miniChart(series, height)}</div>`;
}

export const externalLink = 'target="_blank" rel="noopener"';

export function summaryList(v) {
  const content = v.loading
    ? [['server', skeleton(57, 16), skeleton(40)], ['layout-grid', skeleton(55, 16), skeleton(50)], ['memory-stick', skeleton(51, 16), skeleton(78)]]
    : [['server', value(v.summary.machines, (m) => `${m.up}/${m.total}`), 'machines'], ['layout-grid', value(v.summary.apps, (m) => `${m.up}/${m.total}`), 'apps'], ['memory-stick', value(v.serverRam), 'server RAM']];
  return `<ul class="summary" data-key="summary">${content.map(([i, a, b]) => `<li>${icon(i, 26)}<p><b>${a}</b><span class="label">${b}</span></p></li>`).join('')}</ul>`;
}

export function statusLine(s) {
  return `<p class="status ${s.level}">${icon(s.icon, 28)}<span>${esc(s.sentence)}</span></p>`;
}

/** Machine as a list row, on the phone and inside the detail panel. */
export function machineRow(d, v) {
  const s = shownStatus(d, v);
  const problems = s === 'ok' ? '' : `<span class="problem-line ${STATUS[s].cls}">${dot(s)}${STATUS[s].text}</span>`;
  return `<a class="machine-row ${v.stale || s === 'ok' ? '' : STATUS[s].cls}" href="#machine/${d.id}" data-key="${d.id}"><span class="machine-icon">${itemIcon(d.id)}</span>
    <span class="machine-name"><span class="name">${esc(d.name)}</span>${v.stale ? '' : problems}</span>
    <span class="column"><span class="label">CPU</span>${value(d.cpu)}</span><span class="column"><span class="label">RAM</span>${value(d.ram)}</span></a>`;
}
