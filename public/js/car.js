// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

import { ROAD, findSegment } from './track.js';

export const PLAYER = {
  maxSpeed: ROAD.segmentLength * 60,
  accel: ROAD.segmentLength * 35,
  braking: ROAD.segmentLength * 55,
  decel: ROAD.segmentLength * 14,
  offRoadDecel: ROAD.segmentLength * 40,
  offRoadLimit: ROAD.segmentLength * 25,
  centrifugal: 0.28,
  steerSpeed: 2.6,
};

export function createPlayer() {
  return {
    z: 0,
    x: 0,
    speed: 0,
    percent: 0,
  };
}

export function updatePlayer(player, segments, trackLength, dt, input) {
  const speedPercent = player.speed / PLAYER.maxSpeed;
  // No lateral move when stationary — steering only scales with forward speed
  if (player.speed > 1) {
    const dx = dt * PLAYER.steerSpeed * speedPercent;
    player.x += input.steer * dx;

    const segment = findSegment(segments, player.z);
    player.x -= dt * PLAYER.steerSpeed * speedPercent * PLAYER.centrifugal * segment.curve;
  }

  const throttle = Number(input.throttle) || 0;
  const brake = Number(input.brake) || 0;

  // Net force: throttle and brake can combine (brake wins if equal-ish)
  player.speed += PLAYER.accel * dt * throttle;
  player.speed -= PLAYER.braking * dt * brake;

  if (throttle < 0.05 && brake < 0.05) {
    player.speed -= PLAYER.decel * dt;
  }

  if (Math.abs(player.x) > 1) {
    if (player.speed > PLAYER.offRoadLimit) {
      player.speed -= PLAYER.offRoadDecel * dt;
    }
    player.x = Math.max(-2, Math.min(2, player.x));
  }

  player.speed = Math.max(0, Math.min(PLAYER.maxSpeed, player.speed));
  player.z = (player.z + dt * player.speed) % trackLength;
  if (player.z < 0) player.z += trackLength;

  player.percent = ((player.z % ROAD.segmentLength) + ROAD.segmentLength) % ROAD.segmentLength / ROAD.segmentLength;
  return findSegment(segments, player.z);
}
