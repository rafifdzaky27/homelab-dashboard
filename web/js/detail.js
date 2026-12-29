import { esc, icon } from './dom.js';
import { clock, capacity, duration, uptime, percent, response, used, size } from './format.js';
import { detailChart } from './charts.js';
import { machineRow, itemIcon, layout, badge, value, shownStatus, externalLink } from './components.js';
import { problemNote } from './view.js';

export function detail(kind, id, v, history, width) {
  if (kind === 'app') { const a = v.apps.find((x) => x.id === id && x.status); return a && appDetail(a, v, history, width); }
  if (id === 'infra') return infraDetail(v);
  const d = v.devices.find((x) => x.id === id);
  return d && machineDetail(d, v, width);
}

const header = (id, name, sub, status) => `<div class="grabber" id="grabber" data-key="grabber"><i></i></div><header class="detail-header" data-key="header"><span class="detail-icon">${itemIcon(id)}</span>
  <div class="detail-name"><h2 id="detail-title">${esc(name)}</h2><p class="label">${esc(sub)}</p></div>${status ? badge(status) : ''}
  <button type="button" class="close" id="close" aria-label="Close">${icon('x', 20)}</button></header>`;
const pill = (label, v, f, cls = '') => (v == null ? '' : `<p class="pill ${cls}"><span class="label">${label}</span>${value(v, f)}</p>`);
const diskPill = (d) => {
  const label = d.disk_label ?? (d.id === 'mybook' ? 'Used' : 'Disk');
  if (d.disk == null || !d.disk_bytes) return pill(label, d.disk);
  return `<p class="pill wide"><span class="label">${label}</span><span class="breakdown"><span class="label">${used(d.disk, d.disk_bytes)}</span>${value(d.disk)}</span></p>`;
};
const textPill = (label, text) => (text ? `<p class="pill"><span class="label">${label}</span><span class="number">${esc(text)}</span></p>` : '');
const button = (url, text, cls) => (url ? `<a class="action ${cls}" href="${esc(url)}" ${externalLink}>${esc(text)}${icon('arrow-up-right', 17)}</a>` : '');

function machineProblems(d, v) {
  return (v.problems ?? []).filter((p) => p.target === d.id).map((p) => {
    const warning = p.level === 'warning';
    return `<div class="explanation ${warning ? 'warning' : ''}">${icon(warning ? 'triangle-alert' : 'circle-x', 20)}<div><p class="sentence">${esc(p.text)}</p><p class="label">${esc(problemNote(p, v.now).long)}</p></div></div>`;
  }).join('');
}

function chart(name, d, key, v, width) {
  const series = d.history?.[key];
  if (!series) return '';
  const end = v.rewind?.t ?? v.data.now, start = end - series.length * d.history.step_s * 1000;
  const g = detailChart({ value: series, w: width, h: ({ phone: 108 }[layout()] ?? 142) - (d.container_ram && layout() !== 'portrait' ? { phone: 10 }[layout()] ?? 18 : 0), start, end, unit: percent });
  const details = key === 'cpu' ? d.cores && `${d.cores} ${d.cores === 1 ? 'core' : 'cores'}` : d.ram != null && d.ram_bytes && used(d.ram, d.ram_bytes);
  return `<section class="chart" data-key="${key}"><p class="chart-header"><span>${name}${details ? `<span class="label">${details}</span>` : ''}</span><b class="number">${d[key] == null ? '–' : percent(d[key])}</b></p>${g}</section>`;
}

function machineDetail(d, v, width) {
  const s = d.noHistory ? 'unknown' : shownStatus(d, v), t = d.tailscale;
  const apps = v.apps.filter((a) => a.host === d.id);
  const container = d.container_ram?.length ? containerRam(d) : '';
  const facts = [
    diskPill(d), pill('Temp', d.temp, (x) => `${Math.round(x)} °C`), pill('Uptime', d.uptime_s, uptime),
    d.last_seen && d.status === 'offline' ? textPill('Last seen', `${duration(v.now - d.last_seen)} ago`) : '',
    t && !v.rewind ? textPill('System', t.os) + textPill('Path', { relay: 'Relayed', direct: 'Direct' }[t.path]) + pill('Sent', t.rx_bytes, size) + pill('Received', t.tx_bytes, size) : '',
  ].join('');
  const empty = d.noHistory ? '<p class="no-data">The history of this device is not kept</p>' : !facts && !d.history ? '<p class="no-data">No data yet</p>' : '';
  const left = chart('CPU', d, 'cpu', v, width) + chart('RAM', d, 'ram', v, width);
  const open = apps.length === 1 ? button(apps[0].url, 'Open app', 'primary') : apps.map((a) => button(a.url, `Open ${a.name}`, 'primary')).join('');
  const action = open + button(d.grafana_url, 'Open in Grafana', '');
  return frame(header(d.id, d.name, d.containers ? `${d.containers} ${d.containers === 1 ? 'container' : 'containers'}` : d.subtitle ?? (d.group === 'infra' ? 'Infrastructure' : 'Machine'), d.id === 'mybook' && s === 'ok' ? '' : s),
    left, `${machineProblems(d, v)}${facts ? `<div class="pill-grid">${facts}</div>` : ''}${container}${empty}`, action, 'machine');
}

function containerRam(d) {
  const five = d.container_ram.slice(0, 5), full = Math.max(1, Math.ceil((five[0].pct + 0.01) / 5) * 5);
  return `<section class="container-ram"><p class="small-title"><b>RAM by container</b><span class="label">${five.length < d.containers ? `top ${five.length} of ${d.containers}` : `${five.length} in total`}</span></p>
    <ul>${five.map((c) => `<li><span>${esc(c.name)}</span><div class="bar"><i style="width:${((c.pct / full) * 100).toFixed(1)}%"></i></div>${d.ram_bytes ? `<b>${capacity((c.pct / 100) * d.ram_bytes)}</b>` : ''}${value(c.pct)}</li>`).join('')}</ul></section>`;
}

function infraDetail(v) {
  const s = v.stale ? 'unknown' : v.infraStatus;
  return frame(header('infra', 'Infrastructure', `${v.infraNormal} of ${v.infra.length} normal`, s), '',
    `<div class="related-list">${v.infra.map((d) => machineRow(d, v)).join('')}</div>`, '', 'infra');
}

function appDetail(a, v, history, width) {
  const s = v.stale ? 'unknown' : a.status, machine = v.devices.find((d) => d.id === a.host);
  let bars = [], step, end, failed = [];
  if (history && v.rewind) {
    const series = history.apps[a.id]?.latency_ms ?? [], i = Math.round((v.rewind.t - Date.parse(history.start)) / (history.step_s * 1000));
    bars = series.slice(Math.max(0, i - 47), i + 1); step = history.step_s; end = v.rewind.t;
  } else if (history) {
    const c = history.checks.apps[a.id];
    bars = c?.latency_ms ?? []; failed = c?.failures ?? []; step = history.checks.step_s; end = Date.parse(history.checks.end);
  }
  const answered = bars.filter((x) => x != null);
  const mean = answered.length ? answered.reduce((x, y) => x + y) / answered.length : null;
  const left = bars.length ? responseBars({ bars, step, end, failed, now: a.latency_ms, limit: v.data.down_after_s, width }) : `<p class="no-data">${history ? 'No checks recorded yet' : 'Loading the checks'}</p>`;
  const home = a.home && !v.rewind ? pill('From outside', a.latency_ms, response) + pill('From home', a.home.latency_ms, response) : '';
  const right = `<div class="pill-grid tall">${bars.length ? textPill('Answered', `${answered.length} of ${bars.length}`) : ''}${pill('Average', mean, response)}${home}</div>
    ${machine ? `<section class="running"><b class="small-title">Runs on this machine</b><div class="related-list one">${machineRow(machine, v)}${icon('chevron-right', 18)}</div></section>` : ''}`;
  return frame(header(a.id, a.name, a.scope === 'public' ? 'Public site' : 'Only from home', s), left, right,
    button(a.url, 'Open app', 'primary') + button(machine?.grafana_url, 'Open in Grafana', ''), 'app');
}

function responseBars({ bars, step, end, failed, now, limit, width }) {
  const max = Math.max(...bars.filter((x) => x != null), 1), full = max * 1.1, n = bars.length;
  const peak = bars.indexOf(max), start = end - n * step * 1000, center = (i) => ((i + 0.5) / n) * 100;
  const content = bars.map((x, i) => `<i class="${x == null ? 'failed' : i === n - 1 ? 'now' : ''}" style="height:${x == null ? 100 : ((x / full) * 100).toFixed(1)}%"></i>`).join('');
  const mark = bars.map((x, i) => (x == null ? `<span class="cross" style="left:${center(i)}%">${icon('x', 18)}</span>` : '')).join('');
  const f = failed.at(-1), position = bars.lastIndexOf(null);
  const note = f ? `<div class="explanation">${icon('circle-x', 20)}<div><p class="sentence">No answer at ${clock(Date.parse(f.at))} for ${duration(f.duration_s * 1000)}</p><p class="label">${f.duration_s < limit ? `Counts as down after ${duration(limit * 1000)}` : 'Counted as down'}</p></div></div>` : '';
  const peakLabel = `<span class="peak" style="left:clamp(30px, ${center(peak)}%, calc(100% - 30px));bottom:${((max / full) * 100).toFixed(1)}%">${response(max)}</span>`;
  return `<section class="response" data-key="response"><div class="response-header"><div><b>Response time</b><p class="label">Last ${duration(n * step * 1000)}, one bar is ${step / 60} min</p></div><b class="large number">${now == null ? '–' : response(now)}</b></div>
    <div class="bar-plot ${f ? 'threaded' : ''}"><div class="bars">${content}${mark}${peakLabel}</div><div class="large-axis">${[start, (start + end) / 2, end].map((t) => `<span>${clock(t)}</span>`).join('')}</div>${f && position >= 0 ? `<i class="failed-thread" style="left:${center(position)}%"></i>` : ''}</div>${note}</section>`;
}

const frame = (top, left, right, action, kind) => `${top}<div class="body body-${kind} ${left ? '' : 'single'}" data-key="body">${left ? `<div class="left-column">${left}</div>` : ''}<div class="right-column">${right}${action ? `<div class="action-row">${action}</div>` : ''}</div></div>`;
