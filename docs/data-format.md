# Data format

The page reads two static files, written by `collector/collector.py`. `web/samples/` has complete examples.

Times are ISO 8601 with an offset. Percentages are 0 to 100. Leave out a field when its value is unknown: the page then shows it as missing. Addresses, tokens and e-mail addresses do not belong in these files, because every visitor can read them.

## data.json

Read every 30 seconds.

| Field | Meaning |
|---|---|
| `updated_at` | When the file was written |
| `stale_after_s` | Age at which the page calls the data old |
| `down_after_s` | How long an app may fail before it counts as down |
| `data_since` | Start of the recorded history. Earlier days show "no data yet" |
| `status` | `ok`, `warning`, `down` or `internet` |
| `summary` | `machines` and `apps`, each with `up` and `total` |
| `problems[]` | What is wrong now: `id`, `kind`, `level`, `target`, `text`, `since`, and optionally `grafana_url` and `forecast` |
| `devices[]` | Machines and devices, see below |
| `apps[]` | `id`, `name`, `scope`, `status`, `latency_ms`, `host`, `url`. `home` holds a second check from inside the network. Without `status` the tile is only a link |
| `tailscale[]` | `id`, `os`, `path`, `tx_bytes`, `rx_bytes`, counted from the server's side |
| `activity[]` | Events of the last seven days: `id`, `kind`, `level`, `target`, `text`, `start`, `end`. An event without `end` is still going on |

`kind` is `silent`, `reboot`, `app`, `home` (an app that only fails from inside the network), `disk`, `memory`, `service`, `certificate`, `internet` or `other`. `level` is `warning`, `down` or `internet`.

A device has `id`, `group`, `name` and `status`. `group` is `physical`, `vm` or `infra`. `status` is `ok`, `warning`, `down`, `online` or `offline`; an offline device is not a problem, and a device without `status` is shown as unknown. Optional fields: `subtitle`, `cpu`, `ram`, `disk`, `disk_label`, `temp`, `uptime_s`, `cores`, `ram_bytes` and `disk_bytes` (the sizes that the percentages refer to), `containers`, `container_ram`, `size`, `last_seen`, `grafana_url`, and `history` with `step_s`, `cpu` and `ram`.

## history.json

The last 24 hours in steps of five minutes, written every five minutes. Read only when someone moves the handle or opens an app.

| Field | Meaning |
|---|---|
| `start`, `step_s` | Time of the first value and the distance between values |
| `devices.<id>` | One list per value: `cpu`, `ram`, `disk`, `temp`, `uptime_s` |
| `apps.<id>` | One list: `latency_ms` |
| `checks` | The last 40 averages of six minutes per app, `null` when a check in that time failed, with `failures` as `at` and `duration_s`. An app with a gap in its checks is left out |
