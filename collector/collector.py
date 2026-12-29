#!/usr/bin/env python3
"""Reads Prometheus and writes data.json and history.json for the dashboard.

Usage: collector.py --config collector.toml --out /srv/homelab [--once]

Only names listed in the config are ever asked for, counted or written. Whether
something is a problem is decided by the alert rules in Prometheus, the same
ones that send the notifications; there are no limits in this file.

If Prometheus cannot be reached, or its rules have stopped running, nothing is
written. The page then sees the age of the last file and calls the data old.
"""
import argparse
import http.client
import json
import os
import re
import sys
import tempfile
import time
import tomllib
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

MINUTE, HOUR, DAY = 60, 3600, 86400
INTERVAL = 30
RULE_MAX_AGE = 120        # the rules run every 30 s
ACTIVITY_DAYS = 7
RANK = {"warning": 1, "down": 2, "internet": 3}
REQUIRED_RULES = {"HostSilent", "SiteDown", "DnsDown", "InternetDown", "DiskAlmostFull"}


class Unavailable(Exception):
    """The data cannot be trusted, so the files must stay as they are."""


# ---------- Prometheus ----------

class Prometheus:
    def __init__(self, url, timeout=10):
        self.url, self.timeout = url.rstrip("/"), timeout

    def _get(self, path, **params):
        url = f"{self.url}/api/v1/{path}?{urllib.parse.urlencode(params)}"
        try:
            with urllib.request.urlopen(url, timeout=self.timeout) as answer:
                body = json.load(answer)
        except (OSError, ValueError, http.client.HTTPException) as error:
            # The query is left out of the message: it holds machine names.
            raise Unavailable(f"Prometheus did not answer {path}: {type(error).__name__}") from None
        if body.get("status") != "success":
            raise Unavailable(f"Prometheus refused {path}")
        return body["data"]

    def query(self, expr, at=None):
        """[(labels, value)]"""
        params = {"query": expr} | ({"time": at} if at else {})
        rows = self._get("query", **params)["result"]
        return [(r["metric"], number(r["value"][1])) for r in rows]

    def range(self, expr, start, end, step):
        """[(labels, {time: value})]"""
        rows = self._get("query_range", query=expr, start=start, end=end, step=step)["result"]
        return [(r["metric"], {round(t): number(v) for t, v in r["values"]}) for r in rows]

    def rules(self):
        return [dict(rule, last=group["lastEvaluation"]) for group in self._get("rules", type="alert")["groups"] for rule in group["rules"]]


def number(text):
    value = float(text)
    return value if value == value and abs(value) != float("inf") else None


# ---------- small helpers ----------

def one_of(names):
    """A label matcher that lists exactly these names."""
    return "|".join(re.sub(r"([.+*?()\[\]{}|^$\\])", r"\\\\\1", n) for n in names)


def tidy(value, digits=1):
    if value is None:
        return None
    value = round(value, digits)
    return int(value) if value == int(value) else value


def percent(value):
    return None if value is None else tidy(max(0.0, min(100.0, value)))


def without_none(record):
    return {k: v for k, v in record.items() if v is not None}


def spoken(seconds):
    """Same wording as duration() in web/js/format.js."""
    seconds = max(0, round(seconds))
    for size, unit in ((DAY, "day"), (HOUR, "hour")):
        if seconds >= size:
            count = seconds // size
            return f"{count} {unit}{'' if count == 1 else 's'}"
    return f"{seconds // MINUTE} min" if seconds >= MINUTE else f"{seconds} sec"


def timestamp(text):
    # Prometheus sends nanoseconds, Python reads at most microseconds.
    return datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", text.replace("Z", "+00:00"))).timestamp()


# ---------- configuration ----------

class Config:
    def __init__(self, raw):
        self.prometheus = raw["prometheus"]
        self.zone = timezone(timedelta(hours=raw.get("utc_offset_hours", 7)))
        self.stale_after = raw.get("stale_after_s", 120)
        self.grafana = raw.get("grafana_url")
        self.server = raw["server"]
        self.drive = raw.get("drive")
        self.personal = raw.get("personal", [])
        self.machines = raw["machines"]
        self.apps = raw["apps"]
        self.by_host = {m["host"]: m for m in self.machines}
        self.app_by_probe = {a["probe"]: a for a in self.apps if "probe" in a}
        self.app_by_home_probe = {a["home_probe"]: a for a in self.apps if "home_probe" in a}
        self.probes = [*self.app_by_probe, *self.app_by_home_probe]
        self.hosts = list(self.by_host)
        ids = [d["id"] for d in [self.server, *([self.drive] if self.drive else []), *self.personal, *self.machines]]
        if len(ids) != len(set(ids)) or len(self.apps) != len({a["id"] for a in self.apps}):
            raise SystemExit("config: every id must be unique")
        for app in self.apps:
            if app.get("host") and app["host"] not in ids:
                raise SystemExit(f"config: app {app['id']} runs on an unknown machine")

    def iso(self, seconds):
        return datetime.fromtimestamp(round(seconds), self.zone).isoformat()


def load(path):
    with open(path, "rb") as file:
        return Config(tomllib.load(file))


# ---------- alarms ----------

class Alarms:
    """Turns alert rules into the problems and events the page shows."""

    def __init__(self, config, prom):
        self.config, self.prom = config, prom
        self.first_seen, self.first_seen_at = {}, 0
        self.known = {}      # start and end of finished alarms, so each is looked up once

    def read_rules(self, now):
        rules = self.prom.rules()
        missing = REQUIRED_RULES - {r["name"] for r in rules}
        if missing:
            raise Unavailable(f"alert rules are missing: {', '.join(sorted(missing))}")
        if now - min(timestamp(r["last"]) for r in rules) > RULE_MAX_AGE:
            raise Unavailable("the alert rules have stopped running")
        self.rules = rules
        self.duration = {r["name"]: r.get("duration", 0) for r in rules}
        self.watched = {r.get("labels", {}).get("host") for r in rules if r["name"] == "HostSilent"}
        return rules

    def read_first_seen(self, now):
        """When each machine first sent data. Alarms from before that are about the installation."""
        if now - self.first_seen_at < HOUR and set(self.first_seen) >= set(self.config.hosts):
            return
        expr = f'min_over_time(timestamp(up{{job="node",host=~"{one_of(self.config.hosts)}"}})[30d:5m])'
        self.first_seen = {m["host"]: t for m, t in self.prom.query(expr, now) if m.get("host") in self.config.by_host}
        self.first_seen_at = now

    # Each function below returns (kind, level, target id, sentence now, sentence afterwards) or None.
    def describe(self, name, labels, value, length):
        c = self.config
        full = f" is {round(value)}% full" if value is not None else " is almost full"
        left = f" has {round(value)}% left" if value is not None else " is almost used up"
        machine = c.by_host.get(labels.get("host"))
        if name == "InternetDown":
            sites = sum(1 for a in c.apps if a.get("scope") == "public" and "probe" in a)
            return "internet", "internet", None, f"The home internet seems to be down. {sites} public {'site' if sites == 1 else 'sites'} cannot be reached", "The home internet was down"
        if name in ("SiteDown", "DnsDown", "CertificateExpiring"):
            probe = labels.get("name")
            app, home = c.app_by_probe.get(probe), c.app_by_home_probe.get(probe)
            if not (app or home):
                return None
            target = (app or home)["id"]
            title = (app or home)["name"]
            if name == "CertificateExpiring":
                text = f"The certificate of {title} expires within 14 days"
                return "certificate", "warning", target, text, text
            if home:
                text = f"{title} cannot be reached from home"
                return "home", "down", target, text, f"{title} could not be reached from home"
            if name == "DnsDown":
                return "app", "down", target, f"{title} DNS is not answering", f"{title} DNS did not answer"
            return "app", "down", target, f"{title} cannot be reached", f"{title} could not be reached"
        if name == "ProxmoxSilent":
            return "silent", "down", c.server["id"], f"{c.server['name']} has sent no data for {length}", f"{c.server['name']} sent no data"
        if name == "ProxmoxMemoryLow":
            return "memory", "warning", c.server["id"], f"{c.server['name']} RAM{left}", f"{c.server['name']} RAM was almost used up"
        if name == "ProxmoxStorageAlmostFull":
            return "disk", "warning", c.server["id"], f"{c.server['name']} SSD{full}", f"{c.server['name']} SSD was almost full"
        if c.drive and name == c.drive.get("alert"):
            return "disk", "warning", c.drive["id"], f"{c.drive['name']}{full}", f"{c.drive['name']} was almost full"
        if not machine:
            # Another machine: not ours to mention. Without any machine or site it is about the house.
            if "host" in labels or "name" in labels:
                return None
            return "other", "warning", None, "Another alarm is on, see Grafana", "Another alarm"
        title = machine["name"]
        if name == "HostSilent":
            return "silent", "down", machine["id"], f"{title} has sent no data for {length}", f"{title} sent no data"
        if name == "HostRebooted":
            return "reboot", "warning", machine["id"], f"{title} restarted", f"{title} restarted"
        if name == "DiskAlmostFull":
            return "disk", "warning", machine["id"], f"{title} disk{full}", f"{title} disk was almost full"
        if name == "MemoryLow":
            return "memory", "warning", machine["id"], f"{title} RAM{left}", f"{title} RAM was almost used up"
        if name == "ServiceFailed":
            return "service", "warning", machine["id"], f"A service failed on {title}", f"A service failed on {title}"
        return "other", "warning", machine["id"], f"Another alarm is on for {title}, see Grafana", f"Another alarm for {title}"

    def began(self, name, labels, fired):
        """When the trouble started, which is earlier than when the alarm went off."""
        host = labels.get("host")
        if name in ("HostSilent", "ProxmoxSilent"):
            series = f'up{{job="node",host="{host}"}}' if name == "HostSilent" else "proxmox_node_uptime_seconds"
            last = [t for _, t in self.prom.query(f"max_over_time(timestamp({series})[30m:15s])", fired) if t]
            if last:
                return max(last)
        elif name == "HostRebooted":
            boot = [t for _, t in self.prom.query(f'node_boot_time_seconds{{job="node",host="{host}"}}', fired) if t]
            if boot:
                return max(boot)
        return fired - self.duration.get(name, 0)

    def ended(self, name, labels, last):
        """When a silent machine was heard again. Other alarms end when they stop."""
        if name in ("HostSilent", "ProxmoxSilent"):
            series = f'up{{job="node",host="{labels.get("host")}"}}' if name == "HostSilent" else "proxmox_node_uptime_seconds"
            back = [t for _, t in self.prom.query(f"min_over_time(timestamp({series})[4m:15s])", last + 2 * MINUTE) if t]
            if back:
                return min(back)
        return last + INTERVAL

    def installing(self, name, labels, start):
        host = labels.get("host")
        if name not in ("HostSilent", "HostRebooted"):
            return False
        first = self.first_seen.get(host)
        return first is None or start < first

    def events(self, now):
        """Every event of the last days, oldest first. An event without an end is a problem now."""
        rules = self.read_rules(now)
        self.read_first_seen(now)
        # An alarm that nobody can be told about is dropped here, before anything is looked up.
        ours = lambda name, labels: self.describe(name, labels, None, "") is not None
        found, firing = [], {}
        for rule in rules:
            for alert in rule.get("alerts", []):
                if alert["state"] != "firing" or not ours(rule["name"], alert["labels"]):
                    continue
                fired = timestamp(alert["activeAt"]) + rule.get("duration", 0)
                start = self.began(rule["name"], alert["labels"], fired)
                firing[self.key(alert["labels"])] = start
                found.append(self.event(rule["name"], alert["labels"], number(alert["value"]), start, None, now))
        spans = {}
        grid = int(now) // INTERVAL * INTERVAL      # fixed moments, so a finished alarm looks the same every time
        # Prometheus answers with at most 11 000 points, so the week is read in parts.
        for day in range(ACTIVITY_DAYS, 0, -2):
            start = grid - day * DAY
            for labels, values in self.prom.range('ALERTS{alertstate="firing"}', start, min(grid, start + 2 * DAY), INTERVAL):
                spans.setdefault(self.key(labels), (labels, set()))[1].update(values)
        for key, (labels, times) in spans.items():
            name = labels["alertname"]
            if not ours(name, labels):
                continue
            for first, last in runs(sorted(times)):
                if last > now - 5 * MINUTE and key in firing:
                    continue        # still going on, already added above
                memo = (key, first, last)
                if last < now - 10 * MINUTE and memo in self.known:
                    start, end = self.known[memo]
                else:
                    start, end = self.began(name, labels, first), self.ended(name, labels, last)
                    self.known[memo] = (start, end)
                if not self.installing(name, labels, start):
                    found.append(self.event(name, labels, None, start, max(end, start + 1), now))
        return self.combine(found)

    @staticmethod
    def key(labels):
        return tuple(sorted((k, v) for k, v in labels.items() if k not in ("__name__", "alertstate", "severity")))

    def event(self, name, labels, value, start, end, now):
        kind, level, target, text, past = self.describe(name, labels, value, spoken((end or now) - start))
        return {"kind": kind, "level": level, "target": target, "text": past if end else text, "start": start, "end": end}

    def combine(self, events):
        """One fault is one event, even when several alarms report it."""
        host_of = {a["id"]: a.get("host") for a in self.config.apps}
        public = {a["id"] for a in self.config.apps if a.get("scope") == "public"}
        far = float("inf")
        touches = lambda a, b, slack=5 * MINUTE: a["start"] < (b["end"] or far) + slack and b["start"] < (a["end"] or far) + slack
        silent = [e for e in events if e["kind"] == "silent"]
        internet = [e for e in events if e["kind"] == "internet"]
        kept = []
        for e in sorted(events, key=lambda e: (e["start"], -RANK[e["level"]])):
            same_state = lambda other: (e["end"] is None) <= (other["end"] is None)
            if e["kind"] == "app" and e["target"] in public and any(touches(e, i) and same_state(i) for i in internet):
                continue
            if e["kind"] in ("app", "home") and any(host_of.get(e["target"]) == s["target"] and touches(e, s) and same_state(s) for s in silent):
                continue
            if e["kind"] == "reboot":
                before = [s for s in silent if s["target"] == e["target"] and s["end"] and touches(e, s)]
                if before:
                    before[0]["text"] = before[0]["text"].removesuffix(", then restarted") + ", then restarted"
                    continue
            twin = next((k for k in kept if (k["kind"], k["target"]) == (e["kind"], e["target"]) and touches(e, k)), None)
            if twin:
                if e["end"] is None:
                    twin["text"] = e["text"]
                twin["end"] = None if None in (twin["end"], e["end"]) else max(twin["end"], e["end"])
                continue
            kept.append(e)
        # The same app can fail from outside and from home at once.
        outside = [e for e in kept if e["kind"] == "app"]
        kept = [e for e in kept if not (e["kind"] == "home" and any(o["target"] == e["target"] and touches(e, o) and (o["end"] is None) >= (e["end"] is None) for o in outside))]
        for e in kept:
            e["id"] = f"{e['kind']}-{e['target'] or 'home'}-{round(e['start'])}"
        return kept


def runs(times, gap=5 * MINUTE):
    """[(first, last)] of times that follow each other closely."""
    out = []
    for t in times:
        if out and t - out[-1][1] <= gap:
            out[-1][1] = t
        else:
            out.append([t, t])
    return [tuple(r) for r in out]


# ---------- measurements ----------

class Measurements:
    """The numbers of every listed machine, as PromQL. `window` is the span of the CPU average."""

    def __init__(self, config):
        self.config = config
        guests = [m["host"] for m in config.machines if m.get("cpu_from") == "proxmox"]
        # A container sees the processor of the whole server, so its own use comes from Proxmox.
        self.guests, self.others = guests, [h for h in config.hosts if h not in guests]

    def exprs(self, window):
        c, hosts = self.config, f'job="node",host=~"{one_of(self.config.hosts)}"'
        root = f'{hosts},mountpoint="/"'
        out = {
            "ram": [f"100*(1-max by(host)(node_memory_MemAvailable_bytes{{{hosts}}}/node_memory_MemTotal_bytes{{{hosts}}}))"],
            "disk": [f"100*(1-max by(host)(node_filesystem_avail_bytes{{{root}}}/node_filesystem_size_bytes{{{root}}}))"],
            "uptime_s": [f"time()-max by(host)(node_boot_time_seconds{{{hosts}}})"],
            "cpu": [],
        }
        if self.others:
            out["cpu"].append(f'100*(1-avg by(host)(rate(node_cpu_seconds_total{{job="node",mode="idle",host=~"{one_of(self.others)}"}}[{window}])))')
        if self.guests:
            out["cpu"].append(f'100*max by(name)(avg_over_time(proxmox_vm_cpu_percent{{name=~"{one_of(self.guests)}"}}[{window}]))')
        return out

    def server_exprs(self, window):
        s = self.config.server
        storage = one_of(s["storage"])
        out = {
            "cpu": f"100*max(avg_over_time(proxmox_node_cpustat_cpu_percent[{window}]))",
            "ram": "100*(1-max(proxmox_node_memory_memavailable_bytes)/max(proxmox_node_memory_memtotal_bytes))",
            "disk": f'100*max(max by(storage)(proxmox_storage_used_bytes{{storage=~"{storage}"}})/max by(storage)(proxmox_storage_total_bytes{{storage=~"{storage}"}}))',
            "uptime_s": "max(proxmox_node_uptime_seconds)",
        }
        if "temperature" in s:
            labels = ",".join(f'{k}="{v}"' for k, v in s["temperature"].items())
            out["temp"] = f"max(node_hwmon_temp_celsius{{{labels}}})"
        return out

    def drive_expr(self):
        d = self.config.drive
        labels = f'job="node",host="{d["host"]}",mountpoint="{d["mountpoint"]}"'
        return f"100*(1-max(node_filesystem_avail_bytes{{{labels}}}/node_filesystem_size_bytes{{{labels}}}))"

    def owner(self, labels):
        """The machine id of a series, or None when the series is not on the list."""
        machine = self.config.by_host.get(labels.get("host") or labels.get("name"))
        return machine and machine["id"]


CLEAN = {"cpu": percent, "ram": percent, "disk": percent, "temp": tidy, "uptime_s": lambda v: None if v is None else round(v)}


class Collector:
    def __init__(self, config, prom):
        self.config, self.prom = config, prom
        self.alarms, self.measure = Alarms(config, prom), Measurements(config)
        self.events = []

    def series(self, start, end, step, window, wanted):
        """{id: {field: [values]}} on a fixed grid. A moment without data is None."""
        grid = list(range(start, end + 1, step))
        out = {}

        def put(ident, field, values):
            line = [CLEAN[field](values.get(t)) for t in grid]
            if any(v is not None for v in line):
                out.setdefault(ident, {})[field] = line

        for field, exprs in self.measure.exprs(window).items():
            for expr in exprs if field in wanted else []:
                for labels, values in self.prom.range(expr, start, end, step):
                    ident = self.measure.owner(labels)
                    if ident:
                        put(ident, field, values)
        for field, expr in self.measure.server_exprs(window).items():
            if field in wanted:
                for _, values in self.prom.range(expr, start, end, step):
                    put(self.config.server["id"], field, values)
        if self.config.drive and "disk" in wanted:
            for _, values in self.prom.range(self.measure.drive_expr(), start, end, step):
                put(self.config.drive["id"], "disk", values)
        return out

    def sizes(self):
        """{id: {cores, ram_bytes, disk_bytes}}: what a percentage is a percentage of."""
        c, m, out = self.config, self.measure, {}
        hosts = f'job="node",host=~"{one_of(c.hosts)}"'

        def put(ident, field, value):
            if ident and value:
                out.setdefault(ident, {})[field] = round(value)

        for field, expr in (("cores", f'count by(host)(node_cpu_seconds_total{{{hosts},mode="idle"}})'),
                            ("ram_bytes", f"max by(host)(node_memory_MemTotal_bytes{{{hosts}}})"),
                            ("disk_bytes", f'max by(host)(node_filesystem_size_bytes{{{hosts},mountpoint="/"}})')):
            for labels, value in self.prom.query(expr):
                put(m.owner(labels), field, value)
        storage = one_of(c.server["storage"])
        for field, expr in (("cores", "max(proxmox_node_cpustat_cpus_ratio)"),
                            ("ram_bytes", "max(proxmox_node_memory_memtotal_bytes)"),
                            # The size of the fullest storage, because that is the one whose percentage is shown.
                            ("disk_bytes", f'max by(storage)(proxmox_storage_total_bytes{{storage=~"{storage}"}}) and topk(1, max by(storage)(proxmox_storage_used_bytes{{storage=~"{storage}"}})/max by(storage)(proxmox_storage_total_bytes{{storage=~"{storage}"}}))')):
            for _, value in self.prom.query(expr):
                put(c.server["id"], field, value)
        if c.drive:
            for _, value in self.prom.query(f'max(node_filesystem_size_bytes{{job="node",host="{c.drive["host"]}",mountpoint="{c.drive["mountpoint"]}"}})'):
                put(c.drive["id"], "disk_bytes", value)
        return out

    def containers(self):
        """{machine id: (count, [{name, pct}])}. Names come from the config, never from Docker."""
        c, out = self.config, {}
        named = [m for m in c.machines if m.get("containers")]
        if not named:
            return out
        hosts = one_of(m["host"] for m in named)
        rows = self.prom.query(f'max by(host,name)(container_memory_working_set_bytes{{name!="",host=~"{hosts}"}})'
                               f'/on(host) group_left max by(host)(node_memory_MemTotal_bytes{{job="node",host=~"{hosts}"}})*100')
        for machine in named:
            mine = [(m.get("name", ""), v) for m, v in rows if m.get("host") == machine["host"] and v is not None]
            if not mine:
                continue
            sums = {}
            for name, value in mine:
                label = next((text for pattern, text in machine["containers"].items() if re.fullmatch(pattern, name)), "other")
                sums[label] = sums.get(label, 0) + value
            out[machine["id"]] = (len(mine), [{"name": k, "pct": tidy(v)} for k, v in sorted(sums.items(), key=lambda kv: -kv[1])])
        return out

    def probe_rows(self, start, end, step):
        """{probe: [(time, milliseconds or None)]}"""
        names = one_of(self.config.probes)
        out = {}
        success = self.prom.range(f'probe_success{{name=~"{names}"}}', start, end, step)
        took = {m.get("name"): v for m, v in self.prom.range(f'probe_duration_seconds{{name=~"{names}"}}', start, end, step)}
        for labels, values in success:
            name = labels.get("name")
            if name in self.config.probes:
                out[name] = [(t, round((took.get(name, {}).get(t) or 0) * 1000) or None if ok else None) for t, ok in sorted(values.items())]
        return out

    def forecast(self, target):
        """Days until the disk is full, only when it really keeps growing."""
        c = self.config
        if c.drive and target == c.drive["id"]:
            labels = f'job="node",host="{c.drive["host"]}",mountpoint="{c.drive["mountpoint"]}"'
        else:
            host = next((m["host"] for m in c.machines if m["id"] == target), None)
            if not host:
                return None
            labels = f'job="node",host="{host}",mountpoint="/"'
        left = f"min(node_filesystem_avail_bytes{{{labels}}})"
        # Two estimates must agree, so one large download is not called a trend.
        days = []
        for window in ("1d", "3d"):
            rows = self.prom.query(f"{left}/(0-min(deriv(node_filesystem_avail_bytes{{{labels}}}[{window}])))/{DAY}")
            if not rows or rows[0][1] is None or not 0 < rows[0][1] < 30:
                return None
            days.append(rows[0][1])
        now = round(self.now)
        rows = self.prom.range(f"100*(1-max(node_filesystem_avail_bytes{{{labels}}}/node_filesystem_size_bytes{{{labels}}}))", now - 3 * DAY, now, 3 * DAY // 12)
        line = [percent(v) for _, v in sorted(rows[0][1].items())] if rows else []
        return {"days": max(1, round(max(days))), "disk": line} if len(line) > 3 else None

    def personal(self):
        """{id: {online, last_seen, direct, rx, tx}}, sent by tailscale_sender.py."""
        ids = [p["id"] for p in self.config.personal]
        if not ids:
            return {}
        out = {}
        for labels, value in self.prom.query(f'{{__name__=~"homelab_device_(online|last_seen|direct|received|sent)",device=~"{one_of(ids)}"}}'):
            if labels.get("device") in ids and value is not None:
                out.setdefault(labels["device"], {})[labels["__name__"].removeprefix("homelab_device_")] = value
        return out

    # ---------- data.json ----------

    def data(self, now):
        c, self.now = self.config, now
        self.events = events = self.alarms.events(now)
        end = int(now)
        series = self.series(end - 89 * MINUTE, end, MINUTE, "2m", ("cpu", "ram", "disk", "temp", "uptime_s"))
        if not any(m["id"] in series for m in c.machines):
            raise Unavailable("Prometheus has no data about any machine")
        problems = [e for e in events if e["end"] is None]
        problems.sort(key=lambda e: (-RANK[e["level"]], e["start"]))
        worst = {}
        for p in problems:
            if p["target"] and p["kind"] not in ("app", "home", "certificate"):
                worst[p["target"]] = max(worst.get(p["target"], p["level"]), p["level"], key=RANK.get)
        containers, sizes = self.containers(), self.sizes()

        def machine(entry, group):
            found = series.get(entry["id"], {})
            latest = {k: v[-1] for k, v in found.items()}
            count, ram = containers.get(entry["id"], (None, None))
            # Without its own alarm a missing machine would go unnoticed, so its state is unknown.
            unknown = "host" in entry and entry["host"] not in self.alarms.watched and not latest
            history = {k: found[k] for k in ("cpu", "ram") if k in found}
            return without_none({
                "id": entry["id"], "group": group, "name": entry["name"], "subtitle": entry.get("subtitle"),
                "status": worst.get(entry["id"]) or (None if unknown else "ok"),
                **{k: latest.get(k) for k in ("cpu", "ram", "disk", "temp", "uptime_s")},
                **sizes.get(entry["id"], {}), "disk_label": entry.get("disk_label"), "containers": count, "container_ram": ram, "grafana_url": c.grafana,
                "history": {"step_s": MINUTE, **history} if history else None,
            })

        devices = [machine(c.server, "physical")]
        seen, tailscale = self.personal(), []
        for p in c.personal:
            s = seen.get(p["id"], {})
            online = s.get("online")
            devices.append(without_none({
                "id": p["id"], "group": "physical", "name": p["name"], "subtitle": p.get("subtitle"),
                "status": None if online is None else "online" if online else "offline",
                "last_seen": c.iso(s["last_seen"]) if online == 0 and s.get("last_seen") else None,
            }))
            tailscale.append(without_none({
                "id": p["id"], "os": p.get("os"), "path": None if not online or "direct" not in s else "direct" if s["direct"] else "relay",
                "tx_bytes": tidy(s.get("sent"), 0), "rx_bytes": tidy(s.get("received"), 0),
            }))
        if c.drive:
            disk = series.get(c.drive["id"], {}).get("disk", [None])[-1]
            devices.append(without_none({
                "id": c.drive["id"], "group": "physical", "name": c.drive["name"], "subtitle": c.drive.get("subtitle"), "size": c.drive.get("size"),
                "disk": disk, **sizes.get(c.drive["id"], {}), "status": worst.get(c.drive["id"]) or ("ok" if disk is not None else None),
            }))
        devices += [machine(m, m["group"]) for m in c.machines]

        rows = self.probe_rows(end - 2 * MINUTE, end, MINUTE)
        latest = lambda probe: rows[probe][-1][1] if rows.get(probe) else None
        failing = {(p["kind"], p["target"]) for p in problems}
        internet = any(p["kind"] == "internet" for p in problems)
        # A site can be down without a problem of its own, when its machine is the problem.
        reported = {a["labels"].get("name") for r in self.alarms.rules if r["name"] in ("SiteDown", "DnsDown") for a in r.get("alerts", []) if a["state"] == "firing"}
        apps, up, total = [], 0, 0
        for a in c.apps:
            entry = {"id": a["id"], "name": a["name"], "scope": a.get("scope"), "host": a.get("host"), "url": a["url"]}
            if "probe" in a:
                down = a["probe"] in reported or ("app", a["id"]) in failing or (internet and a.get("scope") == "public")
                known = down or a["probe"] in rows
                entry |= {"status": "down" if down else "ok" if known else None, "latency_ms": None if down else latest(a["probe"])}
                total, up = total + 1, up + (known and not down)
            if "home_probe" in a:
                down = a["home_probe"] in reported
                known = down or a["home_probe"] in rows
                if known:
                    entry["home"] = without_none({"status": "down" if down else "ok", "latency_ms": None if down else latest(a["home_probe"])})
                total, up = total + 1, up + (known and not down)
            apps.append(without_none(entry))

        silent = {p["target"] for p in problems if p["kind"] == "silent"}
        lost = [d for d in devices if d["group"] in ("vm", "infra") and (d["id"] in silent or "status" not in d)]
        first = min(self.alarms.first_seen.values(), default=None)
        return {
            "updated_at": c.iso(now), "stale_after_s": c.stale_after, "down_after_s": self.alarms.duration.get("SiteDown", 0),
            **({"data_since": c.iso(first)} if first else {}),
            "status": problems[0]["level"] if problems else "ok",
            "summary": {"machines": {"up": len(c.machines) - len(lost), "total": len(c.machines)}, "apps": {"up": up, "total": total}},
            "problems": [without_none({
                "id": p["id"], "kind": p["kind"], "level": p["level"], "target": p["target"], "text": p["text"], "since": c.iso(p["start"]),
                "grafana_url": c.grafana, "forecast": self.forecast(p["target"]) if p["kind"] == "disk" else None,
            }) for p in problems],
            "devices": devices, "apps": apps, "tailscale": tailscale,
            "activity": [without_none({
                "id": e["id"], "kind": e["kind"], "level": e["level"], "target": e["target"], "text": e["text"],
                "start": c.iso(e["start"]), "end": c.iso(e["end"]) if e["end"] else None,
            }) for e in events],
        }

    # ---------- history.json ----------

    def history(self, now):
        c, step = self.config, 5 * MINUTE
        end = int(now) // step * step
        start = end - DAY
        fields = ("cpu", "ram", "disk", "temp", "uptime_s")
        devices = self.series(start, end, step, "5m", fields)
        rows = self.probe_rows(end - DAY, end, MINUTE)
        apps, checks = {}, {}
        for a in c.apps:
            row = rows.get(a.get("probe"))
            if not row:
                continue
            line = [mean([ms for t, ms in row if g - step < t <= g]) for g in range(start, end + 1, step)]
            apps[a["id"]] = {"latency_ms": line}
            bar, bars = 6 * MINUTE, []
            for n in range(40, 0, -1):
                part = [ms for t, ms in row if end - n * bar < t <= end - (n - 1) * bar]
                bars.append((None if None in part else mean(part)) if part else "gap")
            while bars and bars[0] == "gap":
                bars.pop(0)
            failed = [t for t, ms in row if ms is None and t > end - len(bars) * bar]
            # Time without any check is neither fine nor failed. The chart cannot draw that, so it is left out.
            if bars and "gap" not in bars:
                checks[a["id"]] = {"latency_ms": bars, "failures": [{"at": c.iso(a1), "duration_s": b1 - a1 + MINUTE} for a1, b1 in runs(failed, MINUTE)]}
        return {"start": c.iso(start), "step_s": step, "devices": devices, "apps": apps,
                "checks": {"end": c.iso(end), "step_s": 6 * MINUTE, "apps": checks}}


def mean(values):
    good = [v for v in values if v is not None]
    return round(sum(good) / len(good)) if good else None


# ---------- output ----------

ADDRESS = re.compile(r"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")


def check(config, text):
    """Last line of defence: every visitor can read these files."""
    if ADDRESS.search(text) or EMAIL.search(text):
        raise Unavailable("the result holds an address or an e-mail and was not written")
    if any(host in text for host in config.hosts):
        raise Unavailable("the result holds a technical machine name and was not written")


def write(config, folder, name, content):
    """Replace the file in one step, so a visitor never reads half of it."""
    text = json.dumps(content, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    check(config, text)
    handle, temporary = tempfile.mkstemp(dir=folder, prefix=f".{name}.")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as file:
            file.write(text)
        os.chmod(temporary, 0o644)
        os.replace(temporary, os.path.join(folder, name))
    except BaseException:
        os.unlink(temporary)
        raise


def log(message):
    print(message, file=sys.stderr, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--once", action="store_true", help="write both files once and stop")
    args = parser.parse_args()
    config = load(args.config)
    collector = Collector(config, Prometheus(config.prometheus))
    history_at, broken = 0, None
    while True:
        began = time.time()
        try:
            write(config, args.out, "data.json", collector.data(began))
            if began - history_at >= 5 * MINUTE:
                write(config, args.out, "history.json", collector.history(began))
                history_at = began
            if broken:
                log("working again")
            broken = None
        except Unavailable as error:
            if str(error) != broken:
                log(f"nothing written: {error}")
            broken = str(error)
        except Exception as error:   # keep running, but never print values that may hold names
            broken = type(error).__name__
            trace = error.__traceback__
            while trace.tb_next:
                trace = trace.tb_next
            log(f"nothing written: {broken} at line {trace.tb_lineno}")
        if args.once:
            return 1 if broken else 0
        time.sleep(max(1, INTERVAL - (time.time() - began)))


if __name__ == "__main__":
    sys.exit(main())
