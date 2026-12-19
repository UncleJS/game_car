// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

import { ROAD, findSegment } from './track.js';
import { PLAYER } from './car.js';

const AI_COLORS = ['#3d8bfd', '#7c5cff', '#2ec4b6'];

export function createOpponents(trackLength) {
  // Grid just ahead of the player — stationary until the race starts
  const seg = ROAD.segmentLength;
  return [
    {
      id: 'ai-0',
      z: seg * 14,
      x: -0.4,
      speed: 0,
      launchSpeed: PLAYER.maxSpeed * 0.82,
      targetSpeed: PLAYER.maxSpeed * 0.94,
      lane: -0.4,
      color: AI_COLORS[0],
      steer: 0,
      percent: 0,
      hitCooldown: 0,
    },
    {
      id: 'ai-1',
      z: seg * 22,
      x: 0.4,
      speed: 0,
      launchSpeed: PLAYER.maxSpeed * 0.78,
      targetSpeed: PLAYER.maxSpeed * 0.9,
      lane: 0.4,
      color: AI_COLORS[1],
      steer: 0,
      percent: 0,
      hitCooldown: 0,
    },
    {
      id: 'ai-2',
      z: seg * 30,
      x: 0.05,
      speed: 0,
      launchSpeed: PLAYER.maxSpeed * 0.85,
      targetSpeed: PLAYER.maxSpeed * 0.97,
      lane: 0.05,
      color: AI_COLORS[2],
      steer: 0,
      percent: 0,
      hitCooldown: 0,
    },
  ].map((car) => {
    car.z = car.z % trackLength;
    car.percent =
      (((car.z % ROAD.segmentLength) + ROAD.segmentLength) % ROAD.segmentLength) /
      ROAD.segmentLength;
    return car;
  });
}

function clearCarsFromSegments(segments) {
  for (const seg of segments) {
    seg.cars.length = 0;
  }
}

/** Park AI on the grid without moving (countdown / pre-start). */
export function placeOpponents(cars, segments) {
  clearCarsFromSegments(segments);
  for (const car of cars) {
    car.speed = 0;
    car.steer = 0;
    car.percent =
      (((car.z % ROAD.segmentLength) + ROAD.segmentLength) % ROAD.segmentLength) /
      ROAD.segmentLength;
    findSegment(segments, car.z).cars.push(car);
  }
}

/** Green light — AI leave the grid. */
export function releaseOpponents(cars) {
  for (const car of cars) {
    car.speed = car.launchSpeed || PLAYER.maxSpeed * 0.85;
  }
}

export function updateOpponents(cars, segments, trackLength, player, dt) {
  clearCarsFromSegments(segments);

  for (const car of cars) {
    const segment = findSegment(segments, car.z);
    const curvePull = segment.curve * 0.0004 * (car.speed / PLAYER.maxSpeed);
    const desired = car.lane - curvePull * 8;

    let avoid = 0;
    let dz = car.z - player.z;
    while (dz > trackLength / 2) dz -= trackLength;
    while (dz < -trackLength / 2) dz += trackLength;

    if (Math.abs(dz) < ROAD.segmentLength * 14 && Math.abs(car.x - player.x) < 0.4) {
      avoid = car.x >= player.x ? 0.45 : -0.45;
      if (dz > 0 && dz < ROAD.segmentLength * 6) {
        car.speed = Math.min(car.speed, Math.max(player.speed * 1.02, PLAYER.maxSpeed * 0.7));
      }
    }

    const targetX = Math.max(-0.85, Math.min(0.85, desired + avoid));
    const dx = targetX - car.x;
    car.steer = Math.max(-1, Math.min(1, dx * 3));
    car.x += dx * Math.min(1, dt * 2.2);

    let lead = car.z - player.z;
    while (lead < 0) lead += trackLength;
    while (lead >= trackLength) lead -= trackLength;
    const leadSegs = lead / ROAD.segmentLength;
    // Light rubber-band only when very far ahead — keep them competitive
    let goalMul = 1;
    if (leadSegs > 120) goalMul = 0.7;
    else if (leadSegs > 80) goalMul = 0.85;

    const variance = 1 + Math.sin(car.z * 0.0007 + car.id.length) * 0.03;
    const goal = car.targetSpeed * variance * goalMul;
    if (car.speed < goal) car.speed += PLAYER.accel * 0.85 * dt;
    else car.speed -= PLAYER.decel * 0.25 * dt;
    car.speed = Math.max(PLAYER.maxSpeed * 0.45, Math.min(PLAYER.maxSpeed * 0.98, car.speed));

    car.z = (car.z + dt * car.speed) % trackLength;
    if (car.z < 0) car.z += trackLength;
    car.percent =
      (((car.z % ROAD.segmentLength) + ROAD.segmentLength) % ROAD.segmentLength) /
      ROAD.segmentLength;

    findSegment(segments, car.z).cars.push(car);
  }
}

export function overlap(x1, w1, x2, w2, percent = 1) {
  const half = (w1 + w2) * 0.5 * percent;
  return Math.abs(x1 - x2) < half;
}

const HIT_COOLDOWN_S = 0.3;

export function resolvePlayerCollisions(player, cars, trackLength, dt = 0) {
  for (const car of cars) {
    if (car.hitCooldown > 0) car.hitCooldown = Math.max(0, car.hitCooldown - dt);

    let dz = car.z - player.z;
    while (dz > trackLength / 2) dz -= trackLength;
    while (dz < -trackLength / 2) dz += trackLength;

    // Only a car just ahead of the player counts as a hit; a car behind must not slow the player
    if (
      dz > 0 &&
      dz < ROAD.segmentLength * 0.9 &&
      !(car.hitCooldown > 0) &&
      overlap(player.x, 0.3, car.x, 0.3, 0.9)
    ) {
      if (player.speed > car.speed) {
        player.speed *= 0.82;
        car.speed = Math.min(PLAYER.maxSpeed * 0.9, car.speed + PLAYER.maxSpeed * 0.05);
      } else {
        player.speed = Math.min(player.speed + PLAYER.maxSpeed * 0.04, car.speed * 0.95);
      }
      player.x += player.x >= car.x ? 0.06 : -0.06;
      car.hitCooldown = HIT_COOLDOWN_S;
    }
  }
}
