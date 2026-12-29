#!/usr/bin/env python3
"""Sends the state of a few Tailscale devices to Prometheus. Runs on a machine in the tailnet.

Usage: tailscale status --json | tailscale_sender.py --config sender.json [--print]

sender.json: {"url": "http://<monitoring>:9091/api/v1/otlp/v1/metrics", "devices": {"<Tailscale id>": "laptop"}}

Devices that are not in the config are dropped here, before anything leaves this
machine. Names, addresses and accounts are never sent, only the short id.
"""
import argparse
import json
import re
import sys
import time
import urllib.request
from datetime import datetime


def readings(status, devices):
    """{device: {metric: value}} for the listed devices. Traffic is counted from this machine's side."""
    out = {}
    for peer in (status.get("Peer") or {}).values():
        device = devices.get(peer.get("ID"))
        if not device:
            continue
        online = bool(peer.get("Online"))
        values = {"online": int(online), "received": peer.get("RxBytes", 0), "sent": peer.get("TxBytes", 0)}
        if online:
            values["direct"] = int(bool(peer.get("CurAddr")))
        else:
            seen = re.sub(r"(\.\d{6})\d+", r"\1", peer.get("LastSeen", "").replace("Z", "+00:00"))
            seconds = int(datetime.fromisoformat(seen).timestamp()) if seen and not seen.startswith("0001") else 0
            if seconds:
                values["last_seen"] = seconds
        out[device] = values
    return out


def otlp(found, now):
    """The readings as an OpenTelemetry metrics message."""
    names = sorted({name for values in found.values() for name in values})
    return {"resourceMetrics": [{
        "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "homelab-devices"}}]},
        "scopeMetrics": [{"metrics": [{
            "name": f"homelab_device_{name}",
            "gauge": {"dataPoints": [{
                "attributes": [{"key": "device", "value": {"stringValue": device}}],
                "timeUnixNano": str(int(now * 1e9)), "asDouble": values[name],
            } for device, values in sorted(found.items()) if name in values]},
        } for name in names]}],
    }]}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", required=True)
    parser.add_argument("--print", action="store_true", help="show the readings and send nothing")
    args = parser.parse_args()
    with open(args.config, encoding="utf-8") as file:
        config = json.load(file)
    found = readings(json.load(sys.stdin), config["devices"])
    if args.print:
        print(json.dumps(found, indent=2))
        return 0
    if not found:
        print("none of the listed devices is in the tailnet", file=sys.stderr)
        return 1
    request = urllib.request.Request(config["url"], json.dumps(otlp(found, time.time())).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        return 0 if answer.status < 300 else 1


if __name__ == "__main__":
    sys.exit(main())
