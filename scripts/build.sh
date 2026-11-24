#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: scripts/build.sh"
  echo "Build (or rebuild) the image ${IMAGE}."
  usage_common
  exit 0
fi

cd "$REPO_ROOT"
echo "Building ${IMAGE} ..."
podman build --label "$LABEL" --label "$INSTANCE_LABEL" -t "$IMAGE" -f Containerfile .
