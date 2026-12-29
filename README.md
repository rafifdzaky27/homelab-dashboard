# Homelab dashboard

One page that answers one question: is everything at home running?

It opens on a phone, a tablet or a laptop, says "all normal" or what is wrong, and lets you drag back through the last 24 hours to see how it looked at the time. The interface is in Indonesian.

![Dashboard on a laptop with everything running normally](docs/screenshots/laptop-normal.webp)

> [!NOTE]
> The page is finished and runs on sample data. The collector that fills it from Prometheus is the next step and is not in this repository yet. Every number in these screenshots is made up.

## What it does

**The status comes first.** The top line says what is wrong. The problem card says since when, and links to the right Grafana view.

| Disk filling up | Internet down |
|---|---|
| ![A yellow card: the disk is 87% full and will be full in 3 days](docs/screenshots/laptop-warning.webp) | ![A red card: the home internet seems to be down](docs/screenshots/laptop-internet-down.webp) |

**The line is the last 24 hours.** Each spike is an event. Drag the handle, or use the arrow keys, and the whole page shows that moment.

![The page at 12.18 yesterday, when one machine stopped sending data](docs/screenshots/laptop-rewind.webp)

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
  P[Prometheus and Alertmanager] -->|every 30 s, planned| C[Collector]
  C --> J[data.json and riwayat.json]
  J -->|static files| B[Browser]
```

- **Plain HTML, CSS and JavaScript modules.** There is no framework, no build step and no database.
- **The browser only reads two JSON files.** It has no credentials and no access to Prometheus, and it loads nothing from other sites.
- **The server decides what is a problem.** Status and limits are in the JSON, so the page and the alerts cannot disagree.
- **Redraws change the page in place.** Scroll position, keyboard focus and open panels survive a refresh.

The JSON format is described in [docs/data-format.md](docs/data-format.md).

## Try it

You need Node.js 22 or newer.

```bash
git clone https://github.com/rafifdzaky27/homelab-dashboard.git
cd homelab-dashboard
npm start
```

Open <http://localhost:4173/?keadaan=normal>. Change the last word to see another state:

| Address | State |
|---|---|
| `?keadaan=normal` | Everything runs |
| `?keadaan=cek` | A disk is filling up |
| `?keadaan=mati` | A machine is down |
| `?keadaan=putus` | The internet is down |
| `?keadaan=basi` | Data stopped arriving |
| `?keadaan=mundur` | The page at an earlier moment |
| `?keadaan=memuat` | Loading |
| `?keadaan=banyak` | Several problems at once |
| `?keadaan=sebagian` | Missing values and long names |

## Tests

```bash
npm install
npx playwright install chromium
npm test
```

The tests drive the page in Chromium. They check every state at 15 widths from 320 to 2560 pixels, the handle with mouse and keyboard, the panels, stale data, a device with a wrong clock, a server that cannot be reached, and reduced motion.

## Files

| Path | Contents |
|---|---|
| `web/` | The page. Everything except `web/contoh/` goes on the server |
| `web/contoh/` | Sample data, one folder per state |
| `tests/` | Browser tests |
| `tools/serve.mjs` | Local server |
| `tools/build-samples.mjs` | Writes the sample data |
| `tools/build-illustrations.mjs` | Draws the device pictures |
| `tools/build-assets.cjs` | Prepares the background, fog, logos and icons from the design files, which are not published |
| `tools/screenshots.mjs` | Takes the screenshots above |

To use pictures of your own devices, put them in `pribadi/perangkat/` under the same names as in `web/aset/perangkat/`. Git ignores that folder and the local server prefers it.

## License

[MIT](LICENSE) for the code. The photo, font and icons have their own terms, listed in [CREDITS.md](CREDITS.md).
