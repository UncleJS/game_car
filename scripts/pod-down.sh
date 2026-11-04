#!/usr/bin/env bash
set -euo pipefail

NAME="${NAME:-game-car}"

if podman container exists "$NAME" >/dev/null 2>&1; then
  podman rm -f "$NAME" >/dev/null
  echo "Removed container $NAME"
else
  echo "Container $NAME not found"
fi
