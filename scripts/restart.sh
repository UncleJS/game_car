#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
DIR="$(dirname "${BASH_SOURCE[0]}")"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: scripts/restart.sh"
  echo "Run stop.sh, then start.sh."
  source "${DIR}/common.sh"
  usage_common
  exit 0
fi

"${DIR}/stop.sh"
"${DIR}/start.sh"
