// Turns data.json (or one moment from history.json) into what the screens draw.
// Status and thresholds come from the server; nothing here decides whether a value is bad.
import { clock, duration, time, dayName, dayMonth, startOfDay } from './format.js';

const ms = (iso) => (iso ? Date.parse(iso) : null);
const RANK = { internet: 3, down: 2, warning: 1 };
const ICONS = { internet: 'wifi-off', down: 'circle-x', warning: 'triangle-alert' };

export function readData(raw) {
  return {
    ...raw,
    now: ms(raw.updated_at),
    dataSince: ms(raw.data_since),
    events: (raw.activity ?? []).map((e) => ({ ...e, start: ms(e.start), end: ms(e.end) })).sort((a, b) => a.start - b.start),
    problems: (raw.problems ?? []).map((p) => ({ ...p, since: ms(p.since) })).sort((a, b) => RANK[b.level] - RANK[a.level] || a.since - b.since),
  };
}

function statusSentence(problems) {
  if (!problems.length) return { level: 'normal', icon: 'circle-check', sentence: 'All normal' };
  const top = problems[0].level;
  const same = problems.filter((p) => p.level === top);
  const icon = ICONS[top];
  if (top === 'internet') return { level: 'down', icon, sentence: 'Internet down' };
  if (top === 'warning') return { level: 'warning', icon, sentence: `${same.length} ${same.length === 1 ? 'thing' : 'things'} to check` };
  const kind = new Set(same.map((p) => (p.kind === 'silent' ? 'machine' : p.kind === 'app' ? 'app' : 'thing')));
  return { level: 'down', icon, sentence: `${same.length} ${kind.size === 1 ? [...kind][0] : 'thing'}${same.length === 1 ? '' : 's'} down` };
}

/** Text under a problem. The phone has room for one short part. */
export function problemNote(p, now) {
  const since = `Since ${time(p.since, now)}`;
  if (p.level === 'internet') return { long: `${since}, for ${duration(now - p.since)}`, short: `For ${duration(now - p.since)}` };
  if (p.level === 'down') return { long: `${since}, still going on`, short: 'Still going on' };
  const forecast = p.forecast ? `Full in about ${p.forecast.days} ${p.forecast.days === 1 ? 'day' : 'days'}` : '';
  return { long: forecast ? `${forecast} · ${since}` : since, short: since, forecast };
}

export function currentView(data, now, stale) {
  const tailscale = Object.fromEntries((data.tailscale ?? []).map((t) => [t.id, t]));
  const devices = data.devices.map((d) => ({ ...d, last_seen: ms(d.last_seen), tailscale: tailscale[d.id] }));
  const status = stale
    ? { level: 'stale', icon: 'history', sentence: `Last data ${duration(now - data.now)} ago`, sub: 'Trying again every 30 seconds' }
    : { ...statusSentence(data.problems), sub: `Updated ${duration(now - data.now)} ago` };
  return assemble({ data, now, stale, status, devices, apps: data.apps, problems: stale ? [] : data.problems, summary: data.summary, rewind: null });
}

/** The same view at an earlier moment `t`, built from the nearest 5 minute sample and the event list. */
export function pastView(data, history, t, now) {
  const active = data.events.filter((e) => e.start <= t && (e.end ?? Infinity) > t);
  const problems = active.map((e) => ({ ...e, since: e.start })).sort((a, b) => RANK[b.level] - RANK[a.level]);
  const i = history ? Math.max(0, Math.round((t - ms(history.start)) / (history.step_s * 1000))) : -1;
  const read = (series) => series?.[i] ?? null;
  const ownedBy = (id) => problems.find((p) => p.target === id);

  const devices = data.devices.map((d) => {
    const r = history?.devices[d.id];
    const base = { id: d.id, group: d.group, name: d.name, subtitle: d.subtitle, size: d.size, disk_label: d.disk_label, cores: d.cores, ram_bytes: d.ram_bytes, disk_bytes: d.disk_bytes, containers: d.containers, grafana_url: d.grafana_url };
    if (!r) return { ...base, status: 'unknown', noHistory: !!history };
    const p = ownedBy(d.id), n = 18;
    const pieces = (series) => series?.slice(Math.max(0, i - n), i + 1);
    return {
      ...base, status: p ? p.level : 'ok',
      cpu: read(r.cpu), ram: read(r.ram), disk: read(r.disk), temp: read(r.temp), uptime_s: read(r.uptime_s),
      ...(r.cpu ? { history: { step_s: history.step_s, cpu: pieces(r.cpu), ram: pieces(r.ram) } } : {}),
    };
  });
  const disconnected = problems.some((p) => p.level === 'internet');
  const apps = data.apps.map((a) => {
    if (!a.status) return a;
    const down = (disconnected && a.scope === 'public') || problems.some((p) => p.kind === 'app' && p.target === a.id);
    return { ...a, status: down ? 'down' : 'ok', latency_ms: read(history?.apps[a.id]?.latency_ms), home: undefined };
  });
  const downMachines = new Set(problems.filter((p) => p.kind === 'silent').map((p) => p.target)).size;
  const { machines, apps: appCount } = data.summary;
  const summary = {
    machines: { up: machines.total - downMachines, total: machines.total },
    apps: { up: appCount.total - apps.filter((a) => a.status === 'down').length, total: appCount.total },
  };
  const difference = Math.round((startOfDay(now) - startOfDay(t)) / 864e5);
  const day = difference === 0 ? 'today' : difference === 1 ? 'yesterday' : `${dayName(t)} ${dayMonth(t)}`;
  const status = { ...statusSentence(problems), sub: `As it was ${day} at ${clock(t)}`, shortSub: `${day[0].toUpperCase()}${day.slice(1)} at ${clock(t)}` };
  return assemble({ data, now, stale: false, status, devices, apps, problems, summary, rewind: { t, label: `${day[0].toUpperCase()}${day.slice(1)} ${clock(t)}`, text: problems[0]?.text ?? '' } });
}

function assemble(v) {
  const group = (g) => v.devices.filter((d) => d.group === g);
  const infra = group('infra');
  const unwell = infra.filter((d) => d.status !== 'ok');
  const highest = (k) => { const n = infra.map((d) => d[k]).filter((x) => x != null); return n.length ? Math.max(...n) : null; };
  const server = v.devices.find((d) => d.id === 'server');
  return {
    ...v,
    physical: group('physical'), machine: group('vm'), infra,
    infraStatus: unwell.some((d) => d.status === 'down') ? 'down' : unwell.length ? 'warning' : 'ok',
    infraNormal: infra.length - unwell.length, infraCpu: highest('cpu'), infraRam: highest('ram'),
    serverRam: server?.ram ?? null,
  };
}
