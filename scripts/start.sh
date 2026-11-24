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
for _ in $(seq 1 20); do
  systemctl --user is-active --quiet "$APP_SERVICE" && break
  sleep 0.5
done
if ! systemctl --user is-active --quiet "$APP_SERVICE"; then
  echo "${APP_SERVICE} is not active; see: journalctl --user -u ${APP_SERVICE}" >&2
  echo "(Image missing? Run ${JOB:+JOB=$JOB PORT_OFFSET=$PORT_OFFSET }scripts/install.sh)" >&2
  exit 1
fi
echo "Apex Drift is up at ${URL}"
