#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  echo "Usage: scripts/start.sh"
  echo "Start ${POD_SERVICE} and print the URL."
  usage_common
  exit 0
fi

systemctl --user start "$POD_SERVICE"
echo "Apex Drift is up at ${URL}"
