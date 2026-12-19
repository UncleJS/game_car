#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

PURGE=0
REMOVE_QUADLETS=0
for arg in "$@"; do
  case "$arg" in
    --purge) PURGE=1 ;;
    --remove-quadlets) REMOVE_QUADLETS=1 ;;
    -h|--help)
      cat <<USAGE
Usage: scripts/uninstall.sh [--purge] [--remove-quadlets]
Stop the services and remove the pod, containers, built image, unused base
image and leftover units. Volumes and Quadlet units are kept unless:
  --purge            also remove the volume ${VOLUME} and its data
  --remove-quadlets  also remove the units from ${QUADLET_DIR}
USAGE
      usage_common
      exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

echo "Stopping services ..."
systemctl --user stop "$POD_SERVICE" "$APP_SERVICE" 2>/dev/null || true
systemctl --user reset-failed "$POD_SERVICE" "$APP_SERVICE" "$VOLUME_SERVICE" 2>/dev/null || true

echo "Removing containers and pod ..."
podman rm -f --ignore "$APP_CONTAINER" >/dev/null
if [[ -n "$LEGACY_CONTAINER" ]] && podman container exists "$LEGACY_CONTAINER" \
   && [[ -z "$(podman container inspect --format '{{.Pod}}' "$LEGACY_CONTAINER")" ]]; then
  podman rm -f "$LEGACY_CONTAINER" >/dev/null
  echo "Removed container ${LEGACY_CONTAINER} from the former pod-up.sh"
fi
podman pod rm -f --ignore "$POD" >/dev/null

echo "Removing image ${IMAGE} ..."
podman rmi -f --ignore "$IMAGE" >/dev/null
podman image prune -f --filter "label=${INSTANCE_LABEL}" >/dev/null || true

# Dangling intermediate layers (the unnamed build stage carries label ${LABEL}).
# No global `podman builder prune`: it would wipe other repos' build cache too.
podman image prune -f --filter "label=${LABEL}" >/dev/null 2>&1 || true

remove_base_image() {
  local img="$1"
  podman image exists "$img" || return 0
  if podman ps -a --format '{{.Image}}' | grep -qxF "$img"; then
    echo "Kept base image ${img}: another container uses it."
  else
    podman rmi --ignore "$img" >/dev/null 2>&1 \
      && echo "Removed base image ${img}" \
      || echo "Kept base image ${img}: still in use by another image."
  fi
}

if [[ -n "$JOB" ]]; then
  echo "Kept shared base image ${BASE_IMAGE} (job instance)."
else
  remove_base_image "$BASE_IMAGE"
  for img in "${LEGACY_BASE_IMAGES[@]}"; do remove_base_image "$img"; done
fi

if (( PURGE )); then
  # The volume service would recreate the volume; stop it first.
  systemctl --user stop "$VOLUME_SERVICE" 2>/dev/null || true
  if podman volume exists "$VOLUME"; then podman volume rm -f "$VOLUME" >/dev/null; fi
  echo "Removed volume ${VOLUME}"
else
  echo "Kept volume ${VOLUME} (use --purge to remove it)."
fi

if (( REMOVE_QUADLETS )); then
  for unit in "${UNIT_MAP[@]}"; do
    rm -f -- "${QUADLET_DIR:?}/${unit:?}"
  done
  systemctl --user daemon-reload
  systemctl --user reset-failed "$POD_SERVICE" "$APP_SERVICE" "$VOLUME_SERVICE" 2>/dev/null || true
  echo "Removed Quadlet units from ${QUADLET_DIR}"
else
  echo "Kept Quadlet units in ${QUADLET_DIR} (use --remove-quadlets to remove them)."
fi

# Leftover check, filtered to this instance's names.
left=()
podman ps -a --format '{{.Names}}' | grep -qxF "$APP_CONTAINER" && left+=("container $APP_CONTAINER")
podman pod exists "$POD" && left+=("pod $POD")
podman image exists "$IMAGE" && left+=("image $IMAGE")
[[ -n "$(podman images -q --filter "label=${INSTANCE_LABEL}")" ]] && left+=("images labelled ${INSTANCE_LABEL}")
if [[ -n "$LEGACY_CONTAINER" ]] && podman container exists "$LEGACY_CONTAINER" \
   && [[ -z "$(podman container inspect --format '{{.Pod}}' "$LEGACY_CONTAINER")" ]]; then
  left+=("container $LEGACY_CONTAINER")
fi
if (( PURGE )); then
  podman volume exists "$VOLUME" && left+=("volume $VOLUME")
fi
# The repo creates no networks or secrets; check by name and by label anyway.
podman network ls --format '{{.Name}}' | grep -xF -e "$POD" -e "${PREFIX}${SUFFIX}" >/dev/null && left+=("network")
[[ -n "$(podman network ls -q --filter "label=${LABEL}")" ]] && left+=("networks labelled ${LABEL}")
podman secret ls --format '{{.Name}}' | grep -E "^${PREFIX}.*${SUFFIX}$" >/dev/null && left+=("secret")
[[ -n "$(podman secret ls -q --filter "label=${LABEL}" 2>/dev/null)" ]] && left+=("secrets labelled ${LABEL}")
if (( REMOVE_QUADLETS )); then
  for unit in "${UNIT_MAP[@]}"; do
    [[ -e "${QUADLET_DIR}/${unit}" ]] && left+=("unit ${unit}")
  done
fi

if (( ${#left[@]} )); then
  echo "Leftovers found:" >&2
  printf '  %s\n' "${left[@]}" >&2
  exit 1
fi
echo "Uninstall complete; no leftovers."
