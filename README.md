# Apex Drift

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Node.js 26](https://img.shields.io/badge/Node.js-26-339933?logo=nodedotjs&logoColor=white)](Containerfile)
[![Podman](https://img.shields.io/badge/Podman-Quadlet-892CA0?logo=podman&logoColor=white)](quadlet/)
[![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite&logoColor=white)](server/db.js)

Pseudo-3D OutRun-style racing in the browser, with keyboard and Xbox controller support, AI opponents, and SQLite-backed high scores / lap records.

## Table of Contents

- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Ports](#ports)
- [Scripts](#scripts)
  - [Parallel instances](#parallel-instances)
- [Controls](#controls)
- [Stack](#stack)
- [API](#api)
- [License](#license)

## Requirements

- Rootless [Podman](https://podman.io/) with Quadlet
- A systemd user session (`systemctl --user`)

[↑ Back to TOC](#table-of-contents)

## Quick start

```bash
scripts/install.sh   # build the image, install the Quadlet units
scripts/start.sh     # start the pod
```

Open **http://127.0.0.1:10150**

Stop with `scripts/stop.sh`. Scores persist in the Podman volume `game_car_data`.

[↑ Back to TOC](#table-of-contents)

## Ports

The registered host port range is **10150-10159** (00_repoMan registry). All ports are set in [`scripts/common.sh`](scripts/common.sh), and the only host port is published by the Quadlet pod unit [`quadlet/game-car.pod`](quadlet/game-car.pod).

| Host port | Inside the pod | Use |
|-----------|----------------|-----|
| 10150 | 8080 | Web app and API (all interfaces) |

[↑ Back to TOC](#table-of-contents)

## Scripts

Every script supports `-h`/`--help` and works from any directory. Shared names and ports live in `scripts/common.sh`.

| Script | Does |
|--------|------|
| `install.sh` | Checks rootless Podman and the systemd user session, builds the image, renders the units from `quadlet/` into `~/.config/containers/systemd/`, runs `daemon-reload`. |
| `build.sh` | Builds (or rebuilds) `localhost/game-car:latest`. |
| `start.sh` | Starts `game-car-pod.service` and prints the URL. |
| `stop.sh` | Stops `game-car-pod.service`. |
| `restart.sh` | Runs `stop.sh`, then `start.sh`. |
| `uninstall.sh [--purge] [--remove-quadlets]` | Stops the services, removes the pod, container, built image and the unused `node:26-trixie-slim` base image, and resets failed units. Keeps the volume and the Quadlet units unless `--purge` / `--remove-quadlets` is given. Ends with a leftover check that exits non-zero if anything remains. |

Units (Quadlet templates in `quadlet/`, placeholders filled from `scripts/common.sh`):

- `game-car.pod`: the pod, publishes the web port
- `game-car-app.container`: the Node.js app
- `game-car-data.volume`: the volume `game_car_data` with `scores.db`

After a code change: `scripts/build.sh && scripts/restart.sh`.

### Parallel instances

`JOB=<slug> PORT_OFFSET=<n>` (for every script) runs a separate instance: every name gets the suffix `-<slug>` (pod `game-car-<slug>`, image `localhost/game-car-<slug>:latest`, volume `game_car_data-<slug>`, units), and the host port becomes `10150 + n`. `JOB=<slug> scripts/uninstall.sh --purge --remove-quadlets` removes only that instance and keeps the shared base image.

[↑ Back to TOC](#table-of-contents)

## Controls

| Action | Keyboard | Xbox controller |
|--------|----------|-----------------|
| Steer | A/D or ←/→ | Left stick |
| Accelerate | W or ↑ | RT (or A) |
| Brake | S or ↓ | LT (or B) |
| Pause | Esc / P | Start |
| Confirm (menus) | Enter / Space | A |

[↑ Back to TOC](#table-of-contents)

## Stack

- Canvas 2D pseudo-3D client (`public/`), with a license footer in the web UI
- Node.js 26 LTS + Express 5 + `better-sqlite3` 13 (`server/`)
- Single container image in one pod, built from `node:26-trixie-slim` with a multi-stage `Containerfile` and `npm ci` against the committed `package-lock.json`
- SQLite file at `/app/data/scores.db` on the named volume `game_car_data`
- Hardened container: read-only root filesystem, all capabilities dropped, `no-new-privileges`; it stops gracefully on SIGTERM

SQLite is used instead of MariaDB on purpose: there is a single container, the scores table is small, and no database server is needed.

[↑ Back to TOC](#table-of-contents)

## API

- `GET /api/scores`: top 10 race times and lap records
- `POST /api/scores`: `{ "playerName", "totalMs", "bestLapMs" }`

Behavior:

- `createdAt` values are UTC ISO 8601 with `Z` (e.g. `2026-12-19T16:05:09Z`). The database columns are named `created_UTC`; existing databases are migrated automatically on startup.
- `POST /api/scores` is rate-limited to 10 requests per minute per IP (`429` with a `Retry-After` header).
- Malformed JSON returns `400` as JSON; unknown `/api` paths return `404` as JSON.
- Trust model: scores are client-reported and not verified, which is acceptable for a hobby game.

[↑ Back to TOC](#table-of-contents)

## License

Copyright (C) 2026 UncleJS. This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See [LICENSE](LICENSE).

[↑ Back to TOC](#table-of-contents)

---

© 2026 UncleJS — Licensed under [AGPL-3.0-or-later](https://www.gnu.org/licenses/agpl-3.0.txt)
