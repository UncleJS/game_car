# Apex Drift

Pseudo-3D OutRun-style racing in the browser, with keyboard and Xbox controller support, AI opponents, and SQLite-backed high scores / lap records.

## Requirements

- Rootless [Podman](https://podman.io/)

## Quick start

```bash
chmod +x scripts/pod-up.sh scripts/pod-down.sh
./scripts/pod-up.sh
```

Open **http://127.0.0.1:8080**

Stop:

```bash
./scripts/pod-down.sh
```

Scores persist in the Podman volume `game_car_data`.

## Controls

| Action | Keyboard | Xbox controller |
|--------|----------|-----------------|
| Steer | A/D or ←/→ | Left stick |
| Accelerate | W or ↑ | RT (or A) |
| Brake | S or ↓ | LT (or B) |
| Pause | Esc / P | Start |
| Confirm (menus) | Enter / Space | A |

## Stack

- Canvas 2D pseudo-3D client (`public/`)
- Node.js + Express + `better-sqlite3` (`server/`)
- Single container image; SQLite file at `/app/data/scores.db`

## API

- `GET /api/scores` — top 10 race times and lap records
- `POST /api/scores` — `{ "playerName", "totalMs", "bestLapMs" }`
