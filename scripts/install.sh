#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: scripts/install.sh"
  echo "Check prerequisites, build the image, render the Quadlet units into"
  echo "${QUADLET_DIR} and run systemctl --user daemon-reload."
  usage_common
  exit 0
fi

command -v podman >/dev/null || { echo "podman not found" >&2; exit 1; }
if [[ "$(podman info --format '{{.Host.Security.Rootless}}')" != "true" ]]; then
  echo "podman must run rootless" >&2; exit 1
fi
systemctl --user show-environment >/dev/null 2>&1 || {
  echo "no systemd user session (systemctl --user)" >&2; exit 1; }

if [[ -n "$LEGACY_CONTAINER" ]] && podman container exists "$LEGACY_CONTAINER" \
   && [[ -z "$(podman container inspect --format '{{.Pod}}' "$LEGACY_CONTAINER")" ]]; then
  echo "Found container '${LEGACY_CONTAINER}' from the former pod-up.sh (host port 8080)." >&2
  echo "Remove it first: podman rm -f ${LEGACY_CONTAINER} (the volume ${VOLUME} and its scores are kept)." >&2
  exit 1
fi

"${REPO_ROOT}/scripts/build.sh"

mkdir -p "$QUADLET_DIR"
for src in "${!UNIT_MAP[@]}"; do
  render_unit "${QUADLET_SRC}/${src}" "${QUADLET_DIR}/${UNIT_MAP[$src]}"
  echo "Installed ${QUADLET_DIR}/${UNIT_MAP[$src]}"
done
systemctl --user daemon-reload
echo "Installed. Start with: ${JOB:+JOB=$JOB PORT_OFFSET=$PORT_OFFSET }scripts/start.sh"
