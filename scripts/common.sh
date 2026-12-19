#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
#
# Shared names and ports for every lifecycle script. Source, don't run.
#
# Parallel instances: JOB=<slug> suffixes every name with -<slug>;
# PORT_OFFSET=<n> (default 0) is added to every published host port.

# shellcheck disable=SC2034
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

JOB="${JOB:-}"
PORT_OFFSET="${PORT_OFFSET:-0}"
if [[ -n "$JOB" && ! "$JOB" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "JOB must be lowercase letters, digits and dashes: '$JOB'" >&2
  exit 2
fi
if [[ ! "$PORT_OFFSET" =~ ^(0|[1-9][0-9]*)$ ]]; then
  echo "PORT_OFFSET must be a non-negative integer without leading zeros: '$PORT_OFFSET'" >&2
  exit 2
fi
SUFFIX="${JOB:+-$JOB}"

# Registered host port range (00_repoMan registry). The main install (PORT_OFFSET=0)
# publishes only ports inside it; job pods shift them by PORT_OFFSET.
GAMECAR_PORT_RANGE=10150-10159
WEB_HOST_PORT=10150
WEB_HOST_PORT=$((WEB_HOST_PORT + PORT_OFFSET))
WEB_CONTAINER_PORT=8080   # inside the pod, unchanged

PREFIX="game-car"
POD="${PREFIX}${SUFFIX}"
POD_UNIT="${POD}.pod"
POD_SERVICE="${POD}-pod.service"
APP_CONTAINER="${PREFIX}-app${SUFFIX}"
APP_UNIT="${APP_CONTAINER}.container"
APP_SERVICE="${APP_CONTAINER}.service"
# Keeps the volume name of the former pod-up.sh, so existing scores survive.
VOLUME="game_car_data${SUFFIX}"
VOLUME_UNIT="${PREFIX}-data${SUFFIX}.volume"
VOLUME_SERVICE="${PREFIX}-data${SUFFIX}-volume.service"
IMAGE="localhost/${PREFIX}${SUFFIX}:latest"
BASE_IMAGE="docker.io/library/node:26-trixie-slim"
# Base images used by earlier versions; uninstall removes them too when unused.
LEGACY_BASE_IMAGES=("docker.io/library/node:22-bookworm-slim")
LABEL="app=game-car"
INSTANCE_LABEL="game-car.instance=${POD}"   # per instance, so a job uninstall prunes only its own images
# Container started by the former scripts/pod-up.sh (main install only).
if [[ -z "$JOB" ]]; then LEGACY_CONTAINER="game-car"; else LEGACY_CONTAINER=""; fi

QUADLET_SRC="${REPO_ROOT}/quadlet"
QUADLET_DIR="${HOME}/.config/containers/systemd"
# Repo unit file -> installed unit file name.
declare -A UNIT_MAP=(
  [game-car.pod]="$POD_UNIT"
  [game-car-app.container]="$APP_UNIT"
  [game-car-data.volume]="$VOLUME_UNIT"
)

URL="http://127.0.0.1:${WEB_HOST_PORT}"

render_unit() {
  # render_unit <src> <dst>: replace @NAME@ placeholders with the values above.
  sed -e "s|@POD@|${POD}|g" \
      -e "s|@POD_UNIT@|${POD_UNIT}|g" \
      -e "s|@APP_CONTAINER@|${APP_CONTAINER}|g" \
      -e "s|@IMAGE@|${IMAGE}|g" \
      -e "s|@VOLUME@|${VOLUME}|g" \
      -e "s|@VOLUME_UNIT@|${VOLUME_UNIT}|g" \
      -e "s|@WEB_HOST_PORT@|${WEB_HOST_PORT}|g" \
      "$1" > "$2"
}

usage_common() {
  cat <<USAGE
Environment:
  JOB=<slug>        run a separate instance; every name gets the suffix -<slug>
  PORT_OFFSET=<n>   add n to every published host port (default 0)
USAGE
}
