#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: scripts/stop.sh"
  echo "Stop ${POD_SERVICE}."
  usage_common
  exit 0
fi

systemctl --user stop "$POD_SERVICE" 2>/dev/null || true
echo "Stopped ${POD_SERVICE}"
