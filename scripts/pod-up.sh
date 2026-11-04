#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="${IMAGE:-localhost/game-car:latest}"
NAME="${NAME:-game-car}"
VOLUME="${VOLUME:-game_car_data}"
PORT="${PORT:-8080}"

cd "$ROOT"

echo "Building $IMAGE ..."
podman build -t "$IMAGE" -f Containerfile .

if ! podman volume exists "$VOLUME" >/dev/null 2>&1; then
  echo "Creating volume $VOLUME ..."
  podman volume create "$VOLUME" >/dev/null
fi

if podman container exists "$NAME" >/dev/null 2>&1; then
  echo "Removing existing container $NAME ..."
  podman rm -f "$NAME" >/dev/null
fi

echo "Starting $NAME on port $PORT ..."
podman run -d \
  --name "$NAME" \
  -p "${PORT}:8080" \
  -v "${VOLUME}:/app/data:Z" \
  "$IMAGE"

echo "Apex Drift is up at http://127.0.0.1:${PORT}"
echo "Stop with: podman stop ${NAME} && podman rm ${NAME}"
