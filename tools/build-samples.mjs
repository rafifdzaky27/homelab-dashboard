// Writes the sample data set used to build and test every screen: web/samples/<state>/{data,history}.json.
// The numbers come from the design file and are examples only. This folder is never deployed.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(import.meta.dirname, '../web/samples');
const NOW = Date.parse('2026-12-29T09:10:00+07:00');
const MIN = 60e3;
const iso = (ms) => new Date(ms + 7 * 3600e3).toISOString().replace(/\.\d+Z$/, '+07:00');
const at = (text) => Date.parse(`2026-12-${text}:00+07:00`);
const clone = (v) => structuredClone(v);

// Same noise as the sparkline in the design, so the drawn lines can be compared with it.
function noise(count, seed) {
  let s = seed * 7919 + 13, a = 0, b = 0;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const v = Array.from({ length: count }, () => { a = a * 0.72 + (rnd() - 0.5) * 1.1; b = b * 0.93 + (rnd() - 0.5) * 0.35; return a + b; });
  const m = Math.max(...v.map(Math.abs)) || 1;
  return v.map((x) => x / m);
}
const stretch = (v, count) => Array.from({ length: count }, (_, i) => {
  const p = (i / (count - 1)) * (v.length - 1), k = Math.min(v.length - 2, Math.floor(p));
  return v[k] + (v[k + 1] - v[k]) * (p - k);
});
const round = (v) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
const series = (value, swing, seed) => {
  const v = stretch(noise(34, seed), 90).map((x) => round(value + x * swing));
  v[89] = value;
  return v;
};

// id, name, cpu, ram, disk, uptime hours, containers, cpu swing, ram swing, seed, values at 12:18 yesterday
const VM = [
  ['nuvio', 'Nuvio', 8, 59, 48, 20, 13, 6.4, 2, 11, 11, 57],
  ['jellyfin', 'Family Jellyfin', 14, 18, 48, 38, null, 11.2, 3, 12, 3, 17],
  ['arr', 'Radarr and Sonarr', 14, 58, 61, 38, 3, 11.2, 4, 13, 22, 56],
  ['pitwall', 'Pit Wall', 2, 53, 41, 38, 5, 1.6, 2, 14, 2, 52],
  ['gym', 'OpenGym', 1, 55, 27, 38, 3, 1, 2, 15, 1, 54],
  ['paper', 'Warta Fajar', 6, 40, 21, 20.4, null, 4.8, 3, 16, 4, 39],
  ['epigraph', 'Epigraph', 1, 55, 30, 38, 4, 1, 4, 17, 1, 55],
  ['claude', 'Claude', 0, 11, 14, 20.2, null, 1, 2, 18, 2, 12],
];
const INFRA = [
  ['proxy', 'Proxy', 1, 70, 58], ['adguard', 'AdGuard', 1, 50, 38], ['pihole', 'Pi-hole', 2, 57, 24],
  ['tailscale', 'Tailscale', 1, 47, 42], ['wireguard', 'WireGuard', 1, 45, 41], ['monitoring', 'Monitoring', 2, 34, 16],
];

// The machine detail in the design shows CPU between 3% and 31% and RAM between 57% and 62%.
function fit(v, low, high, last) {
  const a = Math.min(...v), b = Math.max(...v);
  const out = v.map((x) => round(low + ((x - a) / (b - a)) * (high - low)));
  // Ease into the current value instead of jumping to it.
  const n = out.length, off = last - out[n - 1];
  return out.map((x, i) => round(Math.max(low, x + off * Math.max(0, (i - (n - 12)) / 11) ** 2)));
}

const devices = [
  {
    id: 'server', group: 'physical', name: 'Server', subtitle: 'ThinkCentre M920s · i5-8500 · 32 GB', status: 'ok',
    cpu: 35, ram: 80, disk: 53, disk_label: 'SSD', temp: 60, uptime_s: 38 * 3600, grafana_url: '#sample-grafana',
    history: { step_s: 60, cpu: series(35, 11, 3), ram: series(80, 2, 5) },
  },
  { id: 'laptop', group: 'physical', name: 'Laptop', subtitle: 'Vivobook Pro 15 · CachyOS', status: 'online' },
  { id: 'ipad', group: 'physical', name: 'iPad', subtitle: 'iPad Pro M2', status: 'offline', last_seen: iso(NOW - 185 * MIN) },
  { id: 'iphone', group: 'physical', name: 'iPhone', subtitle: 'iPhone 17', status: 'offline', last_seen: iso(NOW - 125 * MIN) },
  { id: 'mybook', group: 'physical', name: 'My Book', subtitle: 'Film drive · 3.6 TB', size: '3.6 TB', status: 'ok', disk: 78 },
  ...VM.map(([id, name, cpu, ram, disk, up, containers, cs, rs, seed]) => ({
    id, group: 'vm', name, status: 'ok', cpu, ram, disk, uptime_s: up * 3600, ...(containers ? { containers } : {}), grafana_url: '#sample-grafana',
    history: { step_s: 60, cpu: series(cpu, cs, seed), ram: series(ram, rs, seed + 20) },
  })),
  ...INFRA.map(([id, name, cpu, ram, disk], i) => ({
    id, group: 'infra', name, status: 'ok', cpu, ram, disk, uptime_s: 38 * 3600, grafana_url: '#sample-grafana',
    history: { step_s: 60, cpu: series(cpu, 1, 41 + i), ram: series(ram, 2, 51 + i) },
  })),
];
const GB = 1024 ** 3;
const SIZES = { server: [6, 31.2, 348], mybook: [null, null, 3726], nuvio: [2, 3.8, 62], jellyfin: [4, 2, 31], arr: [2, 3, 31], pitwall: [2, 1.4, 38], epigraph: [2, 2.9, 31], claude: [3, 5.8, 58], proxy: [1, 0.9, 11], monitoring: [2, 2.9, 38] };
for (const d of devices.filter((x) => x.disk != null)) {
  const [cores, ram, disk] = SIZES[d.id] ?? [1, 0.9, 15];
  Object.assign(d, cores ? { cores, ram_bytes: Math.round(ram * GB) } : {}, { disk_bytes: Math.round(disk * GB) });
}
const nuvio = devices.find((d) => d.id === 'nuvio');
nuvio.history = { step_s: 60, cpu: fit(noise(90, 11), 3, 31, 8), ram: fit(stretch(noise(12, 9), 90), 57, 62, 59) };
nuvio.container_ram = [['app', 21], ['database', 14], ['cache', 8], ['proxy', 5], ['worker', 4]].map(([name, pct]) => ({ name, pct }));

const APPS = [
  ['portfolio', 'Portfolio', 'public', 119, null], ['pitwall', 'Pit Wall', 'public', 107, 'pitwall'], ['opengym', 'OpenGym', 'public', 107, 'gym'],
  ['wartafajar', 'Warta Fajar', 'public', 123, 'paper'], ['jellyfin', 'Jellyfin', 'public', 2148, 'jellyfin'], ['nuvio', 'Nuvio', 'public', 2568, 'nuvio'],
  ['radarr', 'Radarr', 'home', 1, 'arr'], ['sonarr', 'Sonarr', 'home', 2, 'arr'], ['dispatcharr', 'Dispatcharr', 'home', 2, 'arr'],
  ['adguard', 'AdGuard', 'home', 7, 'adguard'], ['pihole', 'Pi-hole', 'home', 1, 'pihole'],
];
const apps = [
  ...APPS.map(([id, name, scope, latency_ms, host]) => ({
    id, name, scope, status: 'ok', latency_ms, ...(host ? { host } : {}), url: `https://${id}.example.invalid/`,
    ...(id === 'jellyfin' ? { home: { status: 'ok', latency_ms: 2 } } : {}),
  })),
  ...['proxmox:Proxmox', 'grafana:Grafana', 'tailscale:Tailscale', 'cloudflare:Cloudflare'].map((s) => {
    const [id, name] = s.split(':');
    return { id, name, url: `https://${id}.example.invalid/` };
  }),
];

const activity = [
  { id: 'e1', kind: 'silent', level: 'down', target: 'pihole', text: 'Pi-hole sent no data', start: iso(at('28T12:18')), end: iso(at('28T12:19')) },
  { id: 'e2', kind: 'reboot', level: 'warning', target: 'paper', text: 'Warta Fajar restarted', start: iso(at('28T12:45')), end: iso(at('28T12:50')) },
  { id: 'e3', kind: 'silent', level: 'down', target: 'claude', text: 'Claude sent no data', start: iso(at('28T12:54')), end: iso(at('28T12:55')) },
];

const normal = {
  updated_at: iso(NOW), stale_after_s: 120, down_after_s: 180, status: 'ok', data_since: iso(at('20T00:00')),
  summary: { machines: { up: 14, total: 14 }, apps: { up: 12, total: 12 } },
  problems: [], devices, apps,
  tailscale: [{ id: 'laptop', os: 'CachyOS', path: 'relay', tx_bytes: 28300, rx_bytes: 20068 }, { id: 'ipad', os: 'iPadOS' }, { id: 'iphone', os: 'iOS' }],
  activity,
};

// 24 hours in 5 minute steps. Values at 12:18 yesterday are the ones in the rewind design.
const COUNT = 289, START = NOW - 1440 * MIN, PAST = Math.round((at('28T12:18') - START) / (5 * MIN));
function day(now, past, swing, seed) {
  const v = stretch(noise(96, seed), COUNT).map((x, i) => round(past + (now - past) * Math.max(0, (i - PAST) / (COUNT - 1 - PAST)) + x * swing));
  v[COUNT - 1] = now; v[PAST] = past;
  return v;
}
const uptime = (hours, bootStep) => Array.from({ length: COUNT }, (_, i) => {
  const s = hours * 3600 - (COUNT - 1 - i) * 300;
  return s >= 0 ? Math.round(s) : 17 * 3600 + i * 300 - PAST * 300;
});
const hist = {};
hist.server = { cpu: day(35, 31, 8, 61), ram: day(80, 78, 2, 62), disk: day(53, 53, 0, 1), temp: day(60, 58, 3, 63), uptime_s: uptime(38) };
hist.mybook = { disk: day(78, 78, 0, 1) };
VM.forEach(([id, , cpu, ram, disk, up, , cs, rs, seed, pc, pr]) => { hist[id] = { cpu: day(cpu, pc, cs, seed), ram: day(ram, pr, rs, seed + 20), disk: day(disk, disk, 0, 1), uptime_s: uptime(up) }; });
INFRA.forEach(([id, , cpu, ram, disk], i) => { hist[id] = { cpu: day(cpu, id === 'pihole' ? 1 : cpu, 0.4, 71 + i), ram: day(ram, ram, 0.4, 81 + i), disk: day(disk, disk, 0, 1), uptime_s: uptime(38) }; });
hist.pihole.cpu[PAST] = null; hist.pihole.ram[PAST] = null;

const wobble = (base, count, seed) => noise(count, seed).map((x) => Math.max(1, Math.round(base * (1 + x * 0.18))));
const checks = {}, latency = {};
APPS.forEach(([id, , , ms], i) => {
  latency[id] = { latency_ms: wobble(ms, COUNT, 90 + i) };
  latency[id].latency_ms[PAST] = ms;
  const bars = wobble(ms, 40, 120 + i);
  bars[39] = ms;
  checks[id] = { latency_ms: bars, failures: [] };
});
checks.jellyfin = {
  latency_ms: [1.55, 2.2, 2.05, 2.03, 1.87, 2.17, 1.74, 2.07, 2.09, 1.59, 2.15, 1.72, 1.96, 1.64, 2.13, 1.68, 1.6, 2, 2.13, 1.6, 2.2, 1.87, null, 2, 1.57, 2.18, 1.8, 1.89, 2.12, 2.1, 2.12, 3.1, 2.14, 1.76, 2.2, 2.12, 1.93, 2.1, 1.68, 2.148].map((v) => v && Math.round(v * 1000 * (v === 3.1 || v === 2.148 ? 1 : 1.17))),
  failures: [{ at: iso(at('29T07:22')), duration_s: 60 }],
};
const history = { start: iso(START), step_s: 300, devices: hist, apps: latency, checks: { end: iso(NOW), step_s: 360, apps: checks } };

const set = (d, id, patch) => Object.assign([...d.devices, ...d.apps].find((x) => x.id === id), patch);
const states = { normal: clone(normal) };

const warning = states.warning = clone(normal);
warning.status = 'warning';
warning.problems = [{
  id: 'disk-arr', kind: 'disk', level: 'warning', target: 'arr', text: 'Radarr and Sonarr disk is 87% full', since: iso(at('29T08:40')), grafana_url: '#sample-grafana',
  forecast: { days: 3, disk: [79, 79.4, 79.9, 80.3, 81.2, 82.2, 83, 83.6, 84.6, 85.8, 87] },
}];
set(warning, 'arr', { status: 'warning', disk: 87 });

const down = states.down = clone(normal);
down.status = 'down'; down.summary.machines.up = 13;
down.problems = [{ id: 'silent-pihole', kind: 'silent', level: 'down', target: 'pihole', text: 'Pi-hole has sent no data for 5 min', since: iso(at('29T09:05')), grafana_url: '#sample-grafana' }];
Object.assign(down.devices.find((d) => d.id === 'pihole'), { status: 'down', cpu: null, ram: null });

const disconnected = states.disconnected = clone(normal);
disconnected.status = 'internet'; disconnected.summary.apps.up = 6;
disconnected.problems = [{ id: 'internet', kind: 'internet', level: 'internet', text: 'The home internet seems to be down. 6 public sites cannot be reached', since: iso(at('29T09:07')), grafana_url: '#sample-grafana' }];
disconnected.apps.filter((a) => a.scope === 'public').forEach((a) => { a.status = 'down'; delete a.latency_ms; });

states.stale = clone(normal);

// States the design does not draw, used to check that cards survive real data.
const many = states.many = clone(warning);
many.status = 'down'; many.summary.machines.up = 12;
many.problems = [
  { id: 'silent-jf', kind: 'silent', level: 'down', target: 'jellyfin', text: 'Family Jellyfin has sent no data for 26 min', since: iso(at('29T08:44')), grafana_url: '#sample-grafana' },
  { ...down.problems[0], since: iso(at('28T22:10')), text: 'Pi-hole has sent no data for 11 hours' },
  ...warning.problems,
];
Object.assign(many.devices.find((d) => d.id === 'jellyfin'), { status: 'down', cpu: null, ram: null });
Object.assign(many.devices.find((d) => d.id === 'pihole'), { status: 'down', cpu: null, ram: null });
many.activity = Array.from({ length: 9 }, (_, i) => ({ ...activity[i % 3], id: `b${i}`, start: iso(at('28T01:00') + i * 151 * MIN), end: iso(at('28T01:00') + i * 151 * MIN + 12 * MIN) }));

const partial = states.partial = clone(normal);
partial.data_since = iso(at('28T11:56'));
const bare = Object.fromEntries(partial.devices.map((d) => [d.id, d]));
delete bare.server.temp; delete bare.server.history; delete bare.mybook.disk; delete bare.epigraph.cpu; delete bare.epigraph.history;
delete bare.laptop.subtitle; bare.laptop.status = 'offline'; bare.iphone.last_seen = iso(at('12T08:00')); delete bare.ipad.last_seen;
bare.arr.name = 'Radarr, Sonarr and Dispatcharr for family'; bare.nuvio.containers = 128; bare.server.uptime_s = 412 * 86400;
partial.tailscale = partial.tailscale.filter((t) => t.id !== 'laptop').concat({ id: 'laptop', os: 'CachyOS', tx_bytes: 987654321098, rx_bytes: 123456789012 });
partial.apps.find((a) => a.id === 'nuvio').latency_ms = 12568;
partial.activity = partial.activity.slice(0, 1);

for (const [name, data] of Object.entries(states)) {
  fs.mkdirSync(path.join(OUT, name), { recursive: true });
  fs.writeFileSync(path.join(OUT, name, 'data.json'), JSON.stringify(data));
  fs.writeFileSync(path.join(OUT, name, 'history.json'), JSON.stringify(history));
}
console.log(Object.keys(states).join(' '), fs.statSync(path.join(OUT, 'normal/data.json')).size, fs.statSync(path.join(OUT, 'normal/history.json')).size);
