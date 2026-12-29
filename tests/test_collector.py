"""Tests of the collector with a made-up Prometheus. Run: python3 -m unittest discover tests"""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import threading
import tomllib
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "collector"))
import collector as c          # noqa: E402
import tailscale_sender as ts  # noqa: E402

NOW = 1_800_000_000
MIN, HOUR, DAY = 60, 3600, 86400
STRANGER = "secret-01"       # a machine that is not in the config
HOSTS = ["app-01", "media-01", "dns-02"]
PROBES = ["Jellyfin", "Jellyfin LAN", "Pi-hole"]
RULES = {"HostRebooted": 0, "DiskAlmostFull": 900, "MemoryLow": 600, "ServiceFailed": 600, "SiteDown": 180, "DnsDown": 180,
         "InternetDown": 180, "ProxmoxSilent": 300, "ProxmoxStorageAlmostFull": 900, "MyBookAlmostFull": 900, "SomethingNew": 0}


def config():
    with open(os.path.join(ROOT, "collector/config.example.toml"), "rb") as file:
        return c.Config(tomllib.load(file))


class Fake:
    """Answers like Prometheus, and always offers the unlisted machine as well."""

    def __init__(self):
        self.asked, self.firing, self.past = [], [], []
        self.silent = set()          # hosts without current numbers
        self.failed = {}             # probe: moments of failed checks
        self.rule_age = 10
        self.first = NOW - 5 * DAY
        self.nothing = False
        self.last_data = {}          # host: last sample before it fell silent
        self.falling = -1e6          # bytes per second of free space

    def fire(self, name, /, minutes=10, value=1, **labels):
        self.firing.append((name, labels, NOW - minutes * MIN, value))

    def was(self, name, start, end, /, **labels):
        self.past.append((name, labels, start, end))

    def rules(self):
        last = c.datetime.fromtimestamp(NOW - self.rule_age, c.timezone.utc).isoformat().replace("+00:00", "Z")
        out = [{"name": "HostSilent", "labels": {"host": h}, "duration": 300, "last": last, "alerts": []} for h in [*HOSTS, STRANGER]]
        out += [{"name": n, "duration": d, "last": last, "alerts": []} for n, d in RULES.items()]
        for name, labels, fired, value in self.firing:
            rule = next(r for r in out if r["name"] == name and r.get("labels", {}).get("host") in (None, labels.get("host")))
            active = c.datetime.fromtimestamp(fired - rule["duration"], c.timezone.utc).isoformat()
            rule["alerts"].append({"state": "firing", "labels": {"alertname": name, **labels}, "activeAt": active, "value": str(value)})
        return out

    def rows(self, expr):
        """[(labels, value)] at any moment."""
        hosts = [h for h in [*HOSTS, STRANGER] if h not in self.silent]
        if self.nothing:
            return []
        if "proxmox_vm_cpu" in expr:
            return [({"name": h}, 1.5) for h in hosts if h in ("media-01", STRANGER)]
        if "container_memory" in expr:
            return [({"host": h, "name": n}, v) for h in hosts for n, v in (("app-db-1", 12), ("app-web-1", 5), ("app-web-2", 4), ("token-keeper", 3))]
        if "homelab_device" in expr:
            return [({"__name__": f"homelab_device_{k}", "device": d}, v) for d in ("laptop", STRANGER) for k, v in (("online", 0), ("last_seen", NOW - HOUR), ("sent", 10), ("received", 20))]
        if expr.startswith("count by(host)"):
            return [({"host": h}, 2) for h in hosts]
        if expr.startswith(("max by(host)(node_memory_MemTotal", "max by(host)(node_filesystem_size")):
            return [({"host": h}, 4e9) for h in hosts]
        if "proxmox" in expr or "hwmon" in expr:
            return [({}, 42)]
        if "/media/films" in expr:
            return [({}, 87)]
        return [({"host": h}, 33.33) for h in hosts]

    def query(self, expr, at=None):
        self.asked.append(expr)
        if "[30d:" in expr:
            return [({"host": h}, self.first) for h in [*HOSTS, STRANGER]]
        host = (re.search(r'host="([^"]+)"', expr) or [None, None])[1]
        if "max_over_time(timestamp(" in expr:
            return [({}, self.last_data[host])] if host in self.last_data else []
        if "min_over_time(timestamp(" in expr:
            return [({}, at - 100)]
        if "deriv" in expr:
            return [({}, 5e10 / -self.falling / DAY)] if self.falling < 0 else [({}, -3)]
        if expr.startswith("node_boot_time_seconds"):
            return [({}, at - 45)]
        return self.rows(expr)

    def range(self, expr, start, end, step):
        self.asked.append(expr)
        grid = range(int(start), int(end) + 1, int(step))
        if expr.startswith("ALERTS"):
            return [({"__name__": "ALERTS", "alertname": n, "alertstate": "firing", **l}, {t: 1 for t in grid if a <= t <= b}) for n, l, a, b in self.past]
        if "probe_" in expr:
            ok = "success" in expr
            return [({"name": p}, {t: (0 if t in self.failed.get(p, ()) else 1) if ok else 0.12 for t in grid}) for p in [*PROBES, STRANGER]]
        return [(labels, {t: value for t in grid}) for labels, value in self.rows(expr)]


class Base(unittest.TestCase):
    def setUp(self):
        self.prom, self.config = Fake(), config()

    def data(self):
        self.collector = c.Collector(self.config, self.prom)
        return self.collector.data(NOW)

    def one(self, items, ident):
        return next(i for i in items if i["id"] == ident)


class AllowList(Base):
    def test_an_unlisted_machine_appears_nowhere(self):
        self.prom.fire("HostSilent", host=STRANGER)
        self.prom.fire("DiskAlmostFull", host=STRANGER)
        self.prom.fire("SiteDown", name=STRANGER)
        self.prom.fire("ServiceFailed", host=STRANGER, name="x.service")
        self.prom.was("HostSilent", NOW - DAY, NOW - DAY + HOUR, host=STRANGER)
        said = io.StringIO()
        with contextlib.redirect_stderr(said), contextlib.redirect_stdout(said):
            data = self.data()
            history = self.collector.history(NOW)
        text = json.dumps([data, history]) + said.getvalue() + "".join(self.prom.asked)
        self.assertNotIn(STRANGER, text)
        self.assertEqual(data["status"], "ok")
        self.assertEqual((data["problems"], data["activity"]), ([], []))
        self.assertEqual(data["summary"]["machines"], {"up": 3, "total": 3})

    def test_queries_about_guests_name_the_guests(self):
        self.data()
        for expr in self.prom.asked:
            if "proxmox_vm" in expr or "container_" in expr:
                self.assertRegex(expr, r'(name|host)=~"[a-z]')

    def test_technical_names_stay_out_of_the_files(self):
        self.prom.fire("HostSilent", host="dns-02")
        data = self.data()
        text = json.dumps([data, self.collector.history(NOW)])
        for name in [*HOSTS, "token-keeper", "app-db-1"]:
            self.assertNotIn(name, text)
        nuvio = self.one(data["devices"], "nuvio")
        self.assertEqual(nuvio["containers"], 4)
        self.assertEqual(nuvio["container_ram"], [{"name": "database", "pct": 12}, {"name": "web", "pct": 9}, {"name": "lainnya", "pct": 3}])

    def test_sizes_are_given_for_listed_machines(self):
        devices = self.data()["devices"]
        nuvio = self.one(devices, "nuvio")
        self.assertEqual((nuvio["cores"], nuvio["ram_bytes"], nuvio["disk_bytes"]), (2, 4_000_000_000, 4_000_000_000))
        self.assertIn("disk_bytes", self.one(devices, "mybook"))

    def test_a_file_with_an_address_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            for bad in ("http://192.168.1.2:80", "me@example.com", "app-01"):
                with self.assertRaises(c.Unavailable) as caught:
                    c.write(self.config, folder, "data.json", {"x": bad})
                self.assertNotIn(bad, str(caught.exception))
            self.assertEqual(os.listdir(folder), [])


class MissingData(Base):
    def test_nothing_is_written_without_any_data(self):
        self.prom.nothing = True
        with self.assertRaises(c.Unavailable):
            self.data()

    def test_nothing_is_written_when_the_rules_stopped(self):
        self.prom.rule_age = 600
        with self.assertRaisesRegex(c.Unavailable, "stopped"):
            self.data()

    def test_nothing_is_written_when_a_rule_is_gone(self):
        with mock.patch.dict(RULES), self.assertRaisesRegex(c.Unavailable, "InternetDown"):
            del RULES["InternetDown"]
            self.data()

    def test_missing_numbers_are_left_out(self):
        self.prom.silent = {"dns-02"}
        pihole = self.one(self.data()["devices"], "pihole")
        self.assertEqual(pihole, {"id": "pihole", "group": "infra", "name": "Pi-hole", "status": "ok", "grafana_url": "/buka/grafana"})

    def test_a_machine_without_an_alarm_is_unknown_when_it_is_missing(self):
        self.prom.silent = {"dns-02"}
        with mock.patch.object(Fake, "rules", lambda s, real=Fake.rules: [r for r in real(s) if r.get("labels", {}).get("host") != "dns-02"]):
            data = self.data()
        self.assertNotIn("status", self.one(data["devices"], "pihole"))
        self.assertEqual(data["summary"]["machines"], {"up": 2, "total": 3})

    def test_not_a_number_becomes_nothing(self):
        self.assertIsNone(c.number("NaN"))
        self.assertIsNone(c.number("+Inf"))


class Files(Base):
    def run_once(self, folder, url):
        path = os.path.join(folder, "config.toml")
        with open(os.path.join(ROOT, "collector/config.example.toml"), encoding="utf-8") as file:
            text = file.read().replace("http://127.0.0.1:9090", url)
        with open(path, "w", encoding="utf-8") as file:
            file.write(text)
        said = io.StringIO()
        with mock.patch.object(sys, "argv", ["collector", "--config", path, "--out", folder, "--once"]), contextlib.redirect_stderr(said):
            return c.main(), said.getvalue()

    def test_the_last_file_stays_when_prometheus_is_away(self):
        with tempfile.TemporaryDirectory() as folder:
            target = os.path.join(folder, "data.json")
            with open(target, "w", encoding="utf-8") as file:
                file.write("old")
            code, said = self.run_once(folder, "http://127.0.0.1:9")
            with open(target, encoding="utf-8") as file:
                self.assertEqual(file.read(), "old")
            self.assertEqual(code, 1)
            self.assertIn("nothing written", said)
            self.assertEqual(sorted(os.listdir(folder)), ["config.toml", "data.json"])

    def test_a_broken_answer_is_not_trusted(self):
        class Broken(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Length", "500")
                self.end_headers()
                self.wfile.write(b'{"status":"success","data":')

            def log_message(self, *_):
                pass
        server = HTTPServer(("127.0.0.1", 0), Broken)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with tempfile.TemporaryDirectory() as folder:
            code, _ = self.run_once(folder, f"http://127.0.0.1:{server.server_port}")
            self.assertEqual((code, os.listdir(folder)), (1, ["config.toml"]))
        server.shutdown()
        server.server_close()

    def test_files_are_replaced_whole_and_readable(self):
        with tempfile.TemporaryDirectory() as folder:
            c.write(self.config, folder, "data.json", {"a": 1})
            c.write(self.config, folder, "data.json", {"a": 2})
            path = os.path.join(folder, "data.json")
            self.assertEqual(os.listdir(folder), ["data.json"])
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o644)


class Problems(Base):
    def test_a_silent_machine(self):
        self.prom.last_data["dns-02"] = NOW - 11 * MIN
        self.prom.silent = {"dns-02"}
        self.prom.fire("HostSilent", minutes=1, host="dns-02")
        self.prom.fire("DnsDown", minutes=5, name="Pi-hole")
        data = self.data()
        self.assertEqual(len(data["problems"]), 1, "machine and DNS are one fault")
        problem = data["problems"][0]
        self.assertEqual((problem["target"], problem["level"], problem["text"]), ("pihole", "down", "Pi-hole tidak mengirim data selama 11 menit"))
        self.assertEqual(problem["since"], self.config.iso(NOW - 11 * MIN))
        self.assertEqual(self.one(data["devices"], "pihole")["status"], "down")
        self.assertEqual(self.one(data["apps"], "pihole")["status"], "down")
        self.assertEqual(data["summary"], {"machines": {"up": 2, "total": 3}, "apps": {"up": 2, "total": 3}})
        self.assertNotIn("end", data["activity"][0])

    def test_a_silent_machine_whose_dns_still_answers(self):
        self.prom.fire("HostSilent", host="dns-02")
        data = self.data()
        self.assertEqual(self.one(data["apps"], "pihole")["status"], "ok")
        self.assertEqual(data["summary"]["apps"]["up"], 3)

    def test_the_internet_is_one_problem(self):
        self.prom.fire("InternetDown", minutes=2)
        self.prom.fire("SiteDown", minutes=2, name="Jellyfin", scope="public")
        data = self.data()
        self.assertEqual([p["kind"] for p in data["problems"]], ["internet"])
        self.assertEqual(data["status"], "internet")
        jellyfin = self.one(data["apps"], "jellyfin")
        self.assertEqual((jellyfin["status"], jellyfin["home"]["status"]), ("down", "ok"))
        self.assertNotIn("latency_ms", jellyfin)

    def test_an_app_that_only_fails_at_home(self):
        self.prom.fire("SiteDown", name="Jellyfin LAN")
        data = self.data()
        self.assertEqual(data["problems"][0]["text"], "Jellyfin tidak bisa dibuka dari rumah")
        self.assertEqual(self.one(data["apps"], "jellyfin")["status"], "ok")
        self.assertEqual(data["summary"]["apps"], {"up": 2, "total": 3})

    def test_a_full_disk_with_a_forecast(self):
        self.prom.fire("DiskAlmostFull", value=87.2, host="app-01")
        data = self.data()
        self.assertEqual((data["status"], data["problems"][0]["text"]), ("warning", "Disk Nuvio terisi 87%"))
        self.assertEqual(data["problems"][0]["forecast"]["days"], 1)
        self.assertEqual(self.one(data["devices"], "nuvio")["status"], "warning")
        self.assertEqual(data["summary"]["machines"]["up"], 3)

    def test_no_forecast_for_a_disk_that_does_not_grow(self):
        for falling in (0, -1000):
            self.prom = Fake()
            self.prom.falling = falling
            self.prom.fire("DiskAlmostFull", value=87.2, host="app-01")
            self.assertNotIn("forecast", self.data()["problems"][0])

    def test_the_drive_and_the_server(self):
        self.prom.fire("MyBookAlmostFull", value=91.4)
        self.prom.fire("ProxmoxStorageAlmostFull", value=86, storage="local")
        data = self.data()
        self.assertEqual({p["text"] for p in data["problems"]}, {"My Book terisi 91%", "SSD Server terisi 86%"})
        self.assertEqual({d["id"] for d in data["devices"] if d.get("status") == "warning"}, {"mybook", "server"})

    def test_a_rule_the_page_does_not_know_is_still_reported(self):
        self.prom.fire("SomethingNew", host="app-01")
        data = self.data()
        self.assertEqual(data["problems"][0]["text"], "Ada alarm lain di Nuvio, cek Grafana")

    def test_offline_devices_are_not_a_problem(self):
        data = self.data()
        laptop = self.one(data["devices"], "laptop")
        self.assertEqual((laptop["status"], laptop["last_seen"], data["status"]), ("offline", self.config.iso(NOW - HOUR), "ok"))
        self.assertEqual(data["tailscale"], [{"id": "laptop", "os": "CachyOS", "tx_bytes": 10, "rx_bytes": 20}])

    def test_the_worst_problem_comes_first(self):
        self.prom.fire("DiskAlmostFull", minutes=60, value=88, host="app-01")
        self.prom.fire("HostSilent", minutes=5, host="dns-02")
        self.assertEqual([p["level"] for p in self.data()["problems"]], ["down", "warning"])


class Activity(Base):
    def test_a_past_silence_is_measured_from_the_last_data(self):
        start = NOW - 20 * HOUR
        self.prom.last_data["dns-02"] = start - 9 * MIN
        self.prom.was("HostSilent", start, start + 20 * MIN, host="dns-02")
        event = self.data()["activity"][0]
        self.assertEqual(event["text"], "Pi-hole tidak mengirim data")
        self.assertEqual(event["start"], self.config.iso(start - 9 * MIN))
        self.assertLess(event["start"], event["end"])

    def test_alarms_from_the_installation_are_left_out(self):
        self.prom.first = NOW - DAY
        self.prom.was("HostSilent", NOW - DAY - 5 * MIN, NOW - DAY + MIN, host="app-01")
        self.prom.was("HostRebooted", NOW - DAY + 30, NOW - DAY + 60, host="app-01")
        self.assertEqual(self.data()["activity"], [])

    def test_silence_followed_by_a_restart_is_one_event(self):
        start = NOW - 3 * HOUR
        self.prom.was("HostSilent", start, start + 5 * MIN, host="app-01")
        self.prom.was("HostRebooted", start + 6 * MIN, start + 15 * MIN, host="app-01")
        activity = self.data()["activity"]
        self.assertEqual([e["text"] for e in activity], ["Nuvio tidak mengirim data, lalu menyala ulang"])

    def test_two_separate_events_stay_separate(self):
        for hours in (30, 10):
            self.prom.was("SiteDown", NOW - hours * HOUR, NOW - hours * HOUR + 10 * MIN, name="Jellyfin", scope="public")
        self.assertEqual(len(self.data()["activity"]), 2)

    def test_an_alarm_that_goes_on_is_listed_once(self):
        self.prom.fire("DiskAlmostFull", minutes=60, value=88, host="app-01")
        self.prom.was("DiskAlmostFull", NOW - HOUR, NOW, host="app-01")
        self.assertEqual(len(self.data()["activity"]), 1)

    def test_finished_alarms_are_looked_up_once(self):
        self.prom.was("HostSilent", NOW - 3 * HOUR, NOW - 2 * HOUR, host="app-01")
        self.data()
        before = len(self.prom.asked)
        first = before
        self.collector.data(NOW + 30)
        self.assertLess(len(self.prom.asked) - before, first)


class History(Base):
    def test_one_day_in_steps_of_five_minutes(self):
        self.data()
        history = self.collector.history(NOW)
        self.assertEqual(history["step_s"], 300)
        for fields in history["devices"].values():
            self.assertTrue(all(len(v) == 289 for v in fields.values()))
        self.assertEqual(set(history["devices"]), {"server", "mybook", "nuvio", "jellyfin", "pihole"})
        self.assertEqual(self.one(self.data()["devices"], "nuvio")["history"]["cpu"], [33.3] * 90)

    def test_a_failed_check_marks_its_bar(self):
        end = NOW // 300 * 300
        self.prom.failed["Jellyfin"] = {end - 30 * MIN, end - 29 * MIN}
        self.data()
        checks = self.collector.history(NOW)["checks"]["apps"]["jellyfin"]
        self.assertEqual(checks["latency_ms"].count(None), 2)
        self.assertEqual(checks["failures"], [{"at": self.config.iso(end - 30 * MIN), "duration_s": 120}])


class Sender(unittest.TestCase):
    STATUS = {"Peer": {
        "k1": {"ID": "one", "HostName": "private-name", "Online": True, "CurAddr": "10.0.0.9:1", "RxBytes": 5, "TxBytes": 7, "LastSeen": "0001-01-01T00:00:00Z"},
        "k2": {"ID": "two", "HostName": STRANGER, "Online": False, "LastSeen": "2026-12-19T15:50:13.1Z"},
        "k3": {"ID": "three", "HostName": "phone", "Online": False, "CurAddr": "", "RxBytes": 1, "TxBytes": 2, "LastSeen": "2026-12-19T15:50:13.123456789Z"},
    }}

    def test_only_listed_devices_leave_the_machine(self):
        found = ts.readings(self.STATUS, {"one": "laptop", "three": "iphone"})
        self.assertEqual(found, {"laptop": {"online": 1, "received": 5, "sent": 7, "direct": 1}, "iphone": {"online": 0, "received": 1, "sent": 2, "last_seen": 1797695413}})
        text = json.dumps(ts.otlp(found, NOW))
        for private in ("private-name", STRANGER, "10.0.0.9", "one", "phone\""):
            self.assertNotIn(f'"{private}', text)

    def test_the_message_has_one_gauge_per_metric(self):
        message = ts.otlp({"laptop": {"online": 1}}, NOW)
        metric = message["resourceMetrics"][0]["scopeMetrics"][0]["metrics"][0]
        self.assertEqual(metric["name"], "homelab_device_online")
        self.assertEqual(metric["gauge"]["dataPoints"][0]["asDouble"], 1)


class Wording(unittest.TestCase):
    def test_lengths(self):
        for seconds, text in ((45, "45 detik"), (360, "6 menit"), (3 * HOUR, "3 jam"), (17 * DAY, "17 hari")):
            self.assertEqual(c.spoken(seconds), text)


if __name__ == "__main__":
    unittest.main()
