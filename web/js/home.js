import { esc, icon } from './dom.js';
import { duration, uptime, response, size, startOfDay } from './format.js';
import { trace, forecastChart } from './charts.js';
import { STATUS, machineRow, statusLine, itemIcon, skeleton, layout, badge, metric, value, summaryList, shownStatus, externalLink, dot } from './components.js';
import { problemNote } from './view.js';

const DAY = 864e5;
const PROBLEM_CARD_WIDTH = { laptop: [670, 16], landscape: [565, 12], portrait: [560, 12] };

export function home(v, width, drag) {
  const L = layout();
  return `${header(v, L)}${traceSection(v, L, width, drag)}
    <section class="devices" data-key="devices" aria-label="Devices">${v.loading ? loadingDevices(L) : devices(v, L)}</section>
    <section class="section" data-key="machine"><h2>Machines</h2>${v.loading ? loadingMachines(L) : machine(v, L)}</section>
    <section class="section" data-key="app"><h2>Apps</h2>${v.loading ? loadingApps(L) : app(v, L)}</section>`;
}

function header(v, L) {
  const sub = L === 'portrait' && v.status.shortSub ? v.status.shortSub : v.status.sub;
  return `<header class="header" data-key="header"><div class="identity"><h1>Homelab</h1>
    <div class="status-row">${statusLine(v.status)}<p class="updated" id="updated">${esc(sub)}</p></div></div>${summaryList(v)}</header>`;
}

/* ---------- 24 hour line and problem cards ---------- */

function traceSize(L, width, hasProblem, position) {
  if (!hasProblem || position !== null) return { w: width, h: L === 'phone' ? 132 : 84, label: true };
  if (L === 'phone') return { w: width, h: 28, label: false };
  const [card, distance] = PROBLEM_CARD_WIDTH[L];
  // The line keeps the left part and the card takes the right part, both scale on in-between widths.
  const w = Math.round(L === 'laptop' ? width - (width - 20) / 2 - distance : L === 'landscape' ? width - (width - 16) / 2 - distance : Math.max(120, width - card - distance));
  return { w, h: 84, label: L !== 'portrait' };
}

function traceNote(v, L, u, X, position, drag) {
  const small = u.w < 500;
  if (position !== null) {
    if (!v.rewind?.text || drag) return '';
    const x = X(position) + (small ? 32 : 67), textWidth = v.rewind.text.length * 7.2;
    const left = x + textWidth < u.w - 8 ? x : Math.max(0, X(position) - textWidth - 24);
    return `<p class="trace-note strong" style="left:${left.toFixed(0)}px">${esc(v.rewind.text)}</p>`;
  }
  if (!u.label) return '';
  const start = v.now - DAY;
  const finished = v.data.events.filter((e) => e.end && e.end > start);
  const today = startOfDay(v.now);
  const period = finished.every((e) => e.start < today) ? 'yesterday' : finished.every((e) => e.start >= today) ? 'today' : 'in 24 hours';
  const text = finished.length ? `${finished.length} ${finished.length === 1 ? 'event' : 'events'} ${period}, all recovered` : 'Quiet for 24 hours';
  const textWidth = text.length * 7 + 24;
  // Put the text in the first gap that is wide enough, from the newest event back.
  // A problem that is still going on fills the line up to now, so the text has to end before it.
  const end = v.problems?.length ? X(Math.min(...v.problems.map((p) => p.since))) - 8 : Infinity;
  const limit = [-20, ...finished.map((e) => X(e.start)).filter((x) => x < end), Math.min(end, u.w - (small ? 40 : 60))];
  let left = -1;
  for (let i = limit.length - 2; i >= 0; i--) {
    const begin = limit[i] + (small ? 23 : 34);
    if (begin + textWidth <= limit[i + 1]) { left = begin; break; }
  }
  if (left < 0) return '';
  return `<a class="trace-note" href="#activity" style="left:${left.toFixed(0)}px">${text}${icon('chevron-right', 16)}</a>`;
}

function traceSection(v, L, width, drag) {
  const position = v.rewind?.t ?? null;
  const problems = v.rewind ? [] : v.problems ?? [];
  // While the handle is being dragged the line keeps its width, otherwise it would jump under the finger.
  const u = drag ?? traceSize(L, width, problems.length > 0, position);
  const card = drag?.problems ?? problems;
  const x1 = u.w - 11, X = (t) => 1 + ((t - (v.now - DAY)) / DAY) * (x1 - 1);
  const state = v.loading ? 'loading' : v.stale ? 'stale' : card.some((p) => p.level === 'internet') ? 'disconnected' : card.length ? 'problems' : 'normal';
  const p = position === null ? x1 : X(position);
  const buttonLeft = position !== null && p > u.w - (L === 'phone' ? 250 : 280);
  const picture = trace({
    w: u.w, h: u.h, label: u.label, now: v.now, state, position, labelSize: L === 'phone' ? 13 : 14,
    events: (v.data?.events ?? []).filter((e) => e.end), problemStart: card.length ? Math.min(...card.map((q) => q.since)) : null,
    emptyRight: buttonLeft || drag ? 40 : L === 'phone' ? 210 : 230, emptyLeft: buttonLeft && !drag ? 230 : 0,
  });
  const mid = (u.label ? u.h - 24 : u.h) * 0.6;
  const minutes = position === null ? 0 : Math.round((position - v.now) / 60e3);
  const handle = v.loading || v.stale ? '' : `<div class="handle" id="handle" role="slider" tabindex="0" aria-label="Look back at the last 24 hours" aria-orientation="horizontal"
      aria-valuemin="-1440" aria-valuemax="0" aria-valuenow="${minutes}" aria-valuetext="${position === null ? 'Now' : esc(v.rewind.label)}" style="left:${p.toFixed(1)}px;top:${mid}px">
      <span>${position === null ? '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M11.5 5.5 7.5 10l4 4.5"/></svg>' : '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M7 6.5 4 10l3 3.5M13 6.5l3 3.5-3 3.5"/></svg>'}</span></div>`;
  const pillWidth = L === 'phone' ? 114.4 : 123.2;
  const pill = position === null ? '' : `<p class="clock-pill" style="left:${Math.max(0, Math.min(u.w - pillWidth, p - pillWidth / 2)).toFixed(1)}px;width:${pillWidth}px;top:${(u.label ? u.h - 24 : u.h) - 4}px">${esc(v.rewind.label)}</p>`;
  const back = position === null || drag ? '' : `<button class="back-to-now ${buttonLeft ? 'left' : ''}" id="back" type="button">Back to now${icon('arrow-right', 16)}</button>`;
  const level = v.stale || v.loading ? '' : card.length ? (card[0].level === 'warning' ? 'warning' : 'down') : '';
  return `<section class="trace ${level}" data-key="trace" aria-label="Last 24 hours"><div class="trace-line" id="line" style="width:${u.w}px;height:${u.h}px">${picture}${v.loading ? '' : traceNote(v, L, u, X, position, drag)}${pill}${handle}</div>
    ${back}${card.length ? `<ul class="problems ${card.length > 1 ? 'many' : ''}">${card.map((q) => problemCard(q, v, L)).join('')}</ul>` : ''}</section>`;
}

function problemCard(p, v, L) {
  const k = problemNote(p, v.now), level = p.level === 'warning' ? 'warning' : 'down';
  const symbol = { internet: 'wifi-off', down: 'circle-x', warning: 'triangle-alert' }[p.level];
  const grafana = p.grafana_url ? `<a class="button" href="${esc(p.grafana_url)}" ${externalLink}>Open in Grafana${icon('arrow-up-right', 18)}</a>` : '';
  const narrow = innerWidth < 1140, compact = (narrow && p.text.length > 34) || (L === 'landscape' && p.forecast);
  if (L !== 'phone') return `<li class="problem-card ${level}" data-key="${esc(p.id)}">${icon(symbol, 28)}<div><p class="sentence">${esc(p.text)}</p><p class="label">${esc(compact ? k.forecast || k.short : k.long)}</p></div>${p.forecast && !narrow ? forecastChart(p.forecast.disk) : ''}${grafana}</li>`;
  // A sentence of two lines leaves no room for the forecast line, so the forecast replaces the start time.
  const long = p.text.length > 34 || innerWidth < 390, bottom = long && k.forecast ? k.forecast : k.short;
  return `<li class="problem-card ${level}" data-key="${esc(p.id)}"><div class="content">${icon(symbol, 22)}<p class="sentence">${esc(p.text)}</p></div>
    ${k.forecast && !long ? `<p class="forecast-line">${esc(k.forecast)}</p>` : ''}<div class="bottom"><p class="label">${esc(bottom)}</p>${grafana}</div></li>`;
}

/* ---------- devices ---------- */

const picture = (id, dim) => `<div class="stage"><img src="assets/devices/${id}.webp" alt="" decoding="async" ${dim ? 'class="dim"' : ''}></div>`;
const edge = (s) => (s === 'warning' || s === 'down' ? s : '');

function ariaName(d, status, extra = '') {
  return `aria-label="${esc([d.name, STATUS[status]?.text, extra].filter(Boolean).join(', '))}"`;
}

function devices(v, L) {
  return v.physical.map((d) => (d.id === 'server' ? server(d, v, L) : small(d, v, L))).join('') + infrastructure(v, L);
}

function facts(d) {
  return [[d.disk_label ?? 'Disk', d.disk, undefined], ['Temp', d.temp, (t) => `${Math.round(t)} °C`], ['Uptime', d.uptime_s, uptime]]
    .filter(([, x]) => x != null).map(([l, x, f]) => `<p><span class="label">${l}</span>${value(x, f)}</p>`).join('');
}

function server(d, v, L) {
  const s = shownStatus(d, v), height = { laptop: 36, landscape: 30, portrait: 34, phone: 24 }[L];
  return `<a class="card wide server ${edge(s)}" href="#machine/server" data-key="server" ${ariaName(d, s, d.cpu == null ? '' : `CPU ${Math.round(d.cpu)}%, RAM ${Math.round(d.ram)}%`)}>${picture('server')}
    <div class="data"><div><div class="card-header"><h3>${esc(d.name)}</h3>${badge(s)}</div><p class="label sub">${esc(d.subtitle)}</p></div>
    <div class="content"><div class="two">${metric('CPU', d.cpu, d.history?.cpu, height)}${metric('RAM', d.ram, d.history?.ram, height)}</div><div class="facts">${facts(d)}</div></div></div></a>`;
}

function small(d, v, L) {
  const s = shownStatus(d, v), seen = d.last_seen ? duration(v.now - d.last_seen) : null;
  const missing = d.noHistory, disk = d.disk != null;
  let row = '', content = '';
  if (L === 'phone') {
    if (missing) row = `${dot('unknown')}<span>No history</span>`;
    else if (d.id === 'mybook') row = `${edge(s) ? dot(s) : ''}<span class="${v.stale ? 'faded' : ''}">${[d.size, disk ? `${Math.round(d.disk)}% used` : 'no data yet'].filter(Boolean).join(', ')}</span>`;
    else row = `${dot(s)}<span>${d.status === 'offline' && seen ? `Offline ${seen}` : (STATUS[d.status] ?? STATUS.unknown).text}</span>`;
    row = `<p class="label sub">${row}</p>`;
  } else {
    row = `<p class="label sub">${esc(d.subtitle ?? '')}</p>`;
    if (missing) content = '<p class="bright">History is not kept</p>';
    else if (d.id === 'mybook') content = disk ? `<div class="capacity"><p class="row"><span class="label">Used</span>${value(d.disk)}</p><div class="bar"><i style="width:${Math.min(100, d.disk)}%"></i></div></div>` : '<p class="bright">No data yet</p>';
    else if (d.status === 'offline') content = `<p class="bright">${seen ? `Last seen ${seen} ago` : 'Last seen is unknown'}</p>`;
    else if (d.tailscale?.rx_bytes != null) content = traffic(d.tailscale);
  }
  const showBadge = L !== 'phone' && (d.id !== 'mybook' || edge(s) || s === 'unknown' && !v.stale || v.stale);
  return `<a class="card small ${edge(s)}" href="#machine/${d.id}" data-key="${d.id}" ${ariaName(d, missing ? 'unknown' : s)}>${picture(d.id, missing)}
    <div><div class="card-header"><h3>${esc(d.name)}</h3>${showBadge ? badge(s) : ''}</div>${row}</div>${content}</a>`;
}

// Tailscale counts from the server's side: what the server received is what the laptop sent.
export const traffic = (t) => `<div class="traffic"><p class="label">Tailscale</p><div><p class="row"><span class="label">Sent</span>${value(t.rx_bytes, size)}</p><p class="row"><span class="label">Received</span>${value(t.tx_bytes, size)}</p></div></div>`;

function infrastructure(v, L) {
  const s = v.stale ? 'unknown' : v.infraStatus;
  const services = v.infra.map((d) => {
    const x = shownStatus(d, v), bad = x === 'down' || x === 'warning';
    return `<li class="${edge(x)}">${dot(x)}<span>${esc(d.name)}${bad ? (x === 'down' ? ' down' : ' to check') : ''}</span></li>`;
  }).join('');
  return `<a class="card wide infra ${edge(s)}" href="#machine/infra" data-key="infra" aria-label="Infrastructure, ${v.infraNormal} of ${v.infra.length} normal">${L === 'phone' ? '' : picture('infrastructure')}
    <div class="data"><div><div class="card-header"><h3>Infrastructure</h3>${edge(s) || (v.stale && L !== 'phone') ? badge(s) : ''}</div><p class="normal-count"><span class="number">${v.infraNormal} of ${v.infra.length} normal</span></p></div>
    <div class="content"><ul class="services">${services}</ul><div class="two"><p class="row"><span class="label">Highest CPU</span>${value(v.infraCpu)}</p><p class="row"><span class="label">Highest RAM</span>${value(v.infraRam)}</p></div></div></div></a>`;
}

/* ---------- machines ---------- */

function machine(v, L) {
  if (L === 'phone') return `<div class="card machine-list">${v.machine.map((d) => machineRow(d, v)).join('')}</div>`;
  return `<div class="machine-grid">${v.machine.map((d) => {
    const s = shownStatus(d, v);
    return `<a class="card machine ${edge(s)}" href="#machine/${d.id}" data-key="${d.id}" ${ariaName(d, s, d.cpu == null ? '' : `CPU ${Math.round(d.cpu)}%, RAM ${Math.round(d.ram)}%`)}>${edge(s) ? badge(s, 'floating') : ''}
      <div class="top"><span class="machine-icon">${itemIcon(d.id)}</span>${d.containers ? `<p class="container"><b class="number">${d.containers}</b><span class="label">${d.containers === 1 ? 'container' : 'containers'}</span></p>` : ''}</div>
      <h3>${esc(d.name)}</h3><div class="two">${metric('CPU', d.cpu, d.history?.cpu, 30)}${metric('RAM', d.ram, d.history?.ram, 30)}</div></a>`;
  }).join('')}</div>`;
}

/* ---------- apps ---------- */

function app(v, L) {
  return `<div class="app-grid">${v.apps.map((a) => {
    const s = v.stale ? 'unknown' : a.status, down = s === 'down';
    const key = `data-key="${a.id}"`, open = `class="open" href="${esc(a.url)}" ${externalLink}`;
    if (L === 'phone') {
      const tile = `<span class="tile ${down ? 'down' : ''}">${itemIcon(a.id)}${a.status ? `<span class="corner">${dot(s)}</span>` : ''}</span>`;
      return `<div class="app" ${key}><a ${open} aria-label="Open ${esc(a.name)}">${tile}${a.status ? '' : `<span class="name">${esc(a.name)}</span>`}</a>${a.status ? `<a class="name details" href="#app/${a.id}" aria-label="Details of ${esc(a.name)}, ${STATUS[s].text}">${esc(a.name)}</a>` : ''}</div>`;
    }
    const time = down ? (v.problems.some((p) => p.level === 'internet') ? 'Offline' : 'Down') : a.latency_ms == null ? '–' : response(a.latency_ms);
    const right = a.status ? `<a class="details ${down ? 'down' : ''}" href="#app/${a.id}" aria-label="Details of ${esc(a.name)}, ${STATUS[s].text}, ${time}">${dot(s)}<span class="label number">${time}</span></a>` : `<span class="outbound">${icon('arrow-up-right', 16)}</span>`;
    return `<div class="app glass" ${key}><a ${open}>${itemIcon(a.id)}<span class="name">${esc(a.name)}</span></a>${right}</div>`;
  }).join('')}</div>`;
}

/* ---------- loading: the same boxes with placeholder bars ---------- */

const k = skeleton;
const times = (n, html) => Array.from({ length: n }, () => html).join('');
const silhouette = (w, h) => `<div class="stage"><span class="skeleton" style="width:${w};height:${h};border-radius:16px"></span></div>`;
const loadingMetric = (height) => `<div class="metric"><p class="row">${k(28)}${k(38, 13)}</p><div class="mini" style="height:${height}px;display:grid;align-items:center"><span class="skeleton" style="width:100%;height:3px"></span></div></div>`;

function loadingDevices(L) {
  const phone = L === 'phone', height = { laptop: 36, landscape: 30, portrait: 34, phone: 24 }[L];
  const loadingSmall = (w, content) => `<div class="card small">${silhouette(w, phone ? '100%' : '86%')}<div><div class="card-header"><h3>${k(phone ? 86 : 113, phone ? 13 : 16)}</h3>${phone ? '' : k(86, 28)}</div><p class="label sub">${phone ? k(8, 8) : ''}${k(phone ? 78 : 172)}</p></div>${phone ? '' : content}</div>`;
  const line = `<p class="bright">${k(172)}</p>`;
  return `<div class="card wide server">${silhouette(phone ? '96%' : '62%', phone ? '100%' : '94%')}<div class="data"><div><div class="card-header"><h3>${k(phone ? 90 : 165, 16)}</h3>${k(phone ? 82 : 90, 28)}</div><p class="label sub">${k(phone ? 146 : 226)}</p></div>
      <div class="content"><div class="two">${loadingMetric(height)}${loadingMetric(height)}</div><div class="facts">${times(3, `<p><span class="label">${k(36)}</span><span class="number">${k(48, 13)}</span></p>`)}</div></div></div></div>
    ${loadingSmall('72%', line)}${loadingSmall('42%', line)}${loadingSmall('34%', line)}${loadingSmall('22%', line)}
    <div class="card wide infra">${phone ? '' : silhouette('100%', '86%')}<div class="data"><div><div class="card-header"><h3>${k(200, 16)}</h3></div><p class="normal-count">${k(200, 13)}</p></div>
      <div class="content"><ul class="services">${times(6, `<li>${k(8, 8)}<span>${k(48)}</span></li>`)}</ul><div class="two">${times(2, `<p class="row">${k(76)}${k(34, 13)}</p>`)}</div></div></div></div>`;
}

function loadingMachines(L) {
  if (L === 'phone') return `<div class="card machine-list">${times(8, `<div class="machine-row"><span class="machine-icon">${k(32, 32)}</span><span class="machine-name">${k(110, 12)}</span><span class="column">${k(28)}${k(32, 12)}</span><span class="column">${k(28)}${k(32, 12)}</span></div>`)}</div>`;
  return `<div class="machine-grid">${times(8, `<div class="card machine"><div class="top"><span class="skeleton" style="width:44px;height:44px;border-radius:12px"></span></div><h3>${k(120, 16)}</h3><div class="two">${loadingMetric(30)}${loadingMetric(30)}</div></div>`)}</div>`;
}

function loadingApps(L) {
  if (L === 'phone') return `<div class="app-grid">${times(15, `<div class="app"><span class="open"><span class="tile"></span><span class="name">${k(54)}</span></span></div>`)}</div>`;
  return `<div class="app-grid">${times(15, `<div class="app glass"><span class="open"><span class="skeleton item" style="border-radius:10px"></span><span class="name">${k(76, 12)}</span></span><span class="outbound">${k(48)}</span></div>`)}</div>`;
}

