# Homelab dashboard

One page that answers one question: is everything at home running?

It opens on a phone, a tablet or a laptop, says "all normal" or what is wrong, and lets you drag back through the last 24 hours to see how it looked at the time.

![Dashboard on a laptop with everything running normally](docs/screenshots/laptop-normal.webp)

> [!NOTE]
> Every number in these screenshots is made up. They come from the sample data in `web/samples/`.

## What it does

**The status comes first.** The top line says what is wrong. The problem card says since when, and links to the right Grafana view.

| Disk filling up | Internet down |
|---|---|
| ![A yellow card: the disk is 87% full and will be full in 3 days](docs/screenshots/laptop-warning.webp) | ![A red card: the home internet seems to be down](docs/screenshots/laptop-internet-down.webp) |

**The line is the last 24 hours.** Each spike is an event. Drag the handle, or use the arrow keys, and the whole page shows that moment.

![The page at 12:18 yesterday, when one machine stopped sending data](docs/screenshots/laptop-rewind.webp)

**It does not pretend.** When data stops arriving, the numbers fade and the page says how old they are. A value that is missing is shown as missing.

![Stale data: the numbers are dimmed and the page shows their age](docs/screenshots/laptop-stale.webp)

**Details stay one tap away.** Every machine and app opens a panel with its history. A second page lists the events of the last seven days.

| App detail | Activity |
|---|---|
| ![Response times of one app over four hours](docs/screenshots/laptop-detail.webp) | ![Events of the last seven days](docs/screenshots/laptop-activity.webp) |

**Each screen size has its own layout.**

| Normal | Machine down | Machine detail | Activity |
|---|---|---|---|
| ![Phone, everything normal](docs/screenshots/phone-normal.webp) | ![Phone, one machine down](docs/screenshots/phone-machine-down.webp) | ![Phone, machine detail](docs/screenshots/phone-detail.webp) | ![Phone, activity](docs/screenshots/phone-activity.webp) |

| Tablet, landscape | Tablet, portrait |
|---|---|
| ![Tablet in landscape](docs/screenshots/tablet-landscape.webp) | ![Tablet in portrait](docs/screenshots/tablet-portrait.webp) |

## How it works

```mermaid
flowchart LR
  T[Tailscale sender] --> P
  P[Prometheus and its alert rules] -->|every 30 s| C[Collector]
  C --> J[data.json and history.json]
  J -->|static files| B[Browser]
```

- **Plain HTML, CSS and JavaScript modules.** There is no framework, no build step and no database.
- **The browser only reads two JSON files.** It has no credentials and no access to Prometheus, and it loads nothing from other sites.
- **The alert rules decide what is a problem.** The collector reads the state of the rules that also send the notifications and has no limits of its own, so the page and the alerts cannot disagree.
- **Only listed machines exist.** The collector asks for the names in its config and nothing else. It refuses to write a file that holds an address, an e-mail or a technical machine name.
- **The page lives on the device.** A service worker opens it at once, even over a bad connection, and fetches updates for the next visit. Numbers always come from the server; those of the last visit are shown as old until it answers.
- **Redraws change the page in place.** Scroll position, keyboard focus and open panels survive a refresh.

The JSON format is described in [docs/data-format.md](docs/data-format.md).

## Try it

You need Node.js 22 or newer.

```bash
git clone https://github.com/rafifdzaky27/homelab-dashboard.git
cd homelab-dashboard
npm start
```

Open <http://localhost:4173/?state=normal>. Change the last word to see another state:

| Address | State |
|---|---|
| `?state=normal` | Everything runs |
| `?state=warning` | A disk is filling up |
| `?state=down` | A machine is down |
| `?state=disconnected` | The internet is down |
| `?state=stale` | Data stopped arriving |
| `?state=rewind` | The page at an earlier moment |
| `?state=loading` | Loading |
| `?state=many` | Several problems at once |
| `?state=partial` | Missing values and long names |

## Use your own data

The collector is one Python file (3.11 or newer) without dependencies. It needs a Prometheus with node, probe and Proxmox metrics, and alert rules named as in `collector/collector.py`.

```bash
cp collector/config.example.toml my-config.toml    # fill in your machines, keep it out of Git
python3 collector/collector.py --config my-config.toml --out web --once
npm start
```

Open <http://localhost:4173/>. Without `--once` it writes `data.json` every 30 seconds and `history.json` every five minutes. When Prometheus or its rules stop, it writes nothing, so the page shows old data as old.

To install it, copy the example files to `private/` as `collector.toml` and `links.caddy`, fill them in and run:

```bash
deploy/deploy.sh user@monitoring-machine
```

This sets up the collector as a systemd service and the page on port 8080 behind a read-only Caddy container. The page has no login: keep the port inside your network or VPN. Running it again updates the installation and first saves the previous one in `/var/backups`.

`collector/tailscale_sender.py` is optional. It runs on a machine in your tailnet and sends whether your listed laptop, tablet or phone is online. Install it with `deploy/deploy.sh --sender user@that-machine`.

## Tests

```bash
npm install
npx playwright install chromium
npm test
npm run test:collector
```

The tests drive the page in Chromium. They check every state at 15 widths from 320 to 2560 pixels, the handle with mouse and keyboard, the panels, stale data, a device with a wrong clock, a server that cannot be reached, and reduced motion. The collector runs against a made-up Prometheus that always offers an unlisted machine, which must never show up.

## Files

| Path | Contents |
|---|---|
| `web/` | The page. Everything except `web/samples/` goes on the server |
| `web/samples/` | Sample data, one folder per state |
| `collector/` | The collector, its example config and the Tailscale sender |
| `deploy/` | Install script, systemd units and web server config |
| `tests/` | Browser and collector tests |
| `tools/serve.mjs` | Local server |
| `tools/build-samples.mjs` | Writes the sample data |
| `tools/build-illustrations.mjs` | Draws the device pictures |
| `tools/build-assets.cjs` | Prepares the background, fog, logos and icons from the design files, which are not published |
| `tools/shrink-assets.py` | Shrinks the font and the fog |
| `tools/screenshots.mjs` | Takes the screenshots above |

To use pictures of your own devices, put them in `private/devices/` under the same names as in `web/assets/devices/`. Git ignores that folder and the local server prefers it.

## License

[MIT](LICENSE) for the code. The photo, font and icons have their own terms, listed in [CREDITS.md](CREDITS.md).
