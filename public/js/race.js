// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

import { ROAD, buildTrack, findSegment } from './track.js';
import { PLAYER, createPlayer, updatePlayer } from './car.js';
import {
  createOpponents,
  placeOpponents,
  releaseOpponents,
  updateOpponents,
  resolvePlayerCollisions,
} from './ai.js';
import { renderWorld, VIEW } from './render.js';

export function formatTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const milli = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
}

export function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function progressKey(z, trackLength, lapsCompleted) {
  return lapsCompleted * trackLength + z;
}

/**
 * @param {{ laps?: number, lengthMul?: number }} [opts]
 */
export function createRace(opts = {}) {
  const lapsTotal = Math.max(1, Math.min(10, Math.round(Number(opts.laps) || ROAD.totalLaps)));
  const lengthMul = Math.max(1, Math.min(10, Math.round(Number(opts.lengthMul) || 1)));
  // buildTrack is deterministic per lengthMul, so the cached track is reused
  const { segments, trackLength } = buildTrack(lengthMul);
  const cars = createOpponents(trackLength);
  // Park AI on the grid (do not move until GO)
  placeOpponents(cars, segments);
  return {
    segments,
    trackLength,
    lengthMul,
    player: createPlayer(),
    cars,
    phase: 'countdown',
    countdown: 3,
    countdownAcc: 0,
    goFlash: 0,
    pauseCooldown: 0,
    resumeArmed: false,
    lap: 1,
    lapsTotal,
    // Simulation clock (sum of capped dt while racing), not wall-clock
    simMs: 0,
    lapStartMs: 0,
    raceStartMs: 0,
    currentLapMs: 0,
    bestLapMs: null,
    totalMs: 0,
    checkpointsHit: new Set(),
    lastSegmentIndex: 0,
    finished: false,
    position: 1,
    aiLaps: [0, 0, 0],
    aiLastSeg: [0, 0, 0],
  };
}

function updateLapLogic(race, now) {
  const seg = findSegment(race.segments, race.player.z);
  const prev = race.lastSegmentIndex;
  const curr = seg.index;
  const len = race.segments.length;

  // Mark every segment traversed forward since last frame (fast cars skip segments).
  // Ignore backward moves and big jumps (> half the track) that are not forward.
  const forward = (curr - prev + len) % len;
  if (forward > 0 && forward <= len / 2) {
    for (let k = 1; k <= forward; k++) {
      const idx = (prev + k) % len;
      if (race.segments[idx].checkpoint) race.checkpointsHit.add(idx);
    }
  } else if (seg.checkpoint) {
    race.checkpointsHit.add(curr);
  }

  // Crossed start/finish forward (wrapped from end toward 0)
  const crossedFinish =
    (prev > len * 0.75 && curr < len * 0.25) ||
    (prev > curr && prev - curr > len * 0.5);

  if (crossedFinish && race.phase === 'racing') {
    // Require at least 2 checkpoints before counting a lap (guards reverse/spawn)
    if (race.checkpointsHit.size >= 2 || race.lap === 1) {
      if (race.lap >= 1) {
        const lapMs = now - race.lapStartMs;
        if (lapMs > 2000) {
          if (race.bestLapMs == null || lapMs < race.bestLapMs) {
            race.bestLapMs = lapMs;
          }
          if (race.lap >= race.lapsTotal) {
            race.totalMs = now - race.raceStartMs;
            race.currentLapMs = lapMs;
            race.phase = 'finished';
            race.finished = true;
            race.lastSegmentIndex = curr;
            return;
          }
          race.lap += 1;
          race.lapStartMs = now;
          race.checkpointsHit = new Set();
        }
      }
    }
  }

  race.lastSegmentIndex = curr;
  if (race.phase === 'racing') {
    race.currentLapMs = now - race.lapStartMs;
    race.totalMs = now - race.raceStartMs;
  }
}

function updateAiLaps(race) {
  race.cars.forEach((car, i) => {
    const seg = findSegment(race.segments, car.z);
    const prev = race.aiLastSeg[i] ?? seg.index;
    const curr = seg.index;
    const len = race.segments.length;
    const crossed = prev > len * 0.75 && curr < len * 0.25;
    if (crossed) race.aiLaps[i] = (race.aiLaps[i] || 0) + 1;
    race.aiLastSeg[i] = curr;
  });
}

function updatePosition(race) {
  // On the finishing frame race.lap is not incremented: count all laps as done
  const lapsDone = race.finished ? race.lapsTotal : Math.max(0, race.lap - 1);
  const playerKey = progressKey(race.player.z, race.trackLength, lapsDone);
  let better = 0;
  race.cars.forEach((car, i) => {
    const key = progressKey(car.z, race.trackLength, race.aiLaps[i] || 0);
    if (key > playerKey) better += 1;
  });
  race.position = better + 1;
}

/** Pause a running race (e.g. tab hidden). */
export function pauseRace(race) {
  if (race && race.phase === 'racing') {
    race.phase = 'paused';
    race.pauseCooldown = 0.25;
  }
}

/**
 * Advance race simulation by dt seconds. Returns status flags for UI.
 * Race/lap times use the accumulated simulation clock (race.simMs).
 */
export function stepRace(race, dt, input) {
  if (race.phase === 'finished') {
    return { done: true };
  }

  if (race.pauseCooldown > 0) {
    race.pauseCooldown = Math.max(0, race.pauseCooldown - dt);
  }

  if (
    input.pause &&
    race.pauseCooldown <= 0 &&
    race.goFlash <= 0 &&
    (race.phase === 'racing' || race.phase === 'paused')
  ) {
    race.phase = race.phase === 'paused' ? 'racing' : 'paused';
    race.pauseCooldown = 0.4;
    race.resumeArmed = false;
  }

  // Throttle/brake while paused resumes so controls never feel "dead", but only
  // after they were released once: the gas is usually still held when pausing.
  const pedals = (input.throttle || 0) > 0.2 || (input.brake || 0) > 0.2;
  if (race.phase === 'paused' && !pedals) race.resumeArmed = true;
  if (
    race.phase === 'paused' &&
    race.pauseCooldown <= 0 &&
    race.resumeArmed &&
    pedals
  ) {
    race.phase = 'racing';
    race.pauseCooldown = 0.25;
  }

  if (race.phase === 'paused') {
    if (race.goFlash > 0) race.goFlash = Math.max(0, race.goFlash - dt);
    return { paused: true };
  }

  if (race.phase === 'countdown') {
    race.countdownAcc += dt;
    if (race.countdownAcc >= 1) {
      race.countdownAcc = 0;
      race.countdown -= 1;
      if (race.countdown <= 0) {
        race.phase = 'racing';
        race.goFlash = 0.8;
        race.simMs = 0;
        race.raceStartMs = 0;
        race.lapStartMs = 0;
        releaseOpponents(race.cars);
        race.lastSegmentIndex = findSegment(race.segments, race.player.z).index;
        race.cars.forEach((car, i) => {
          race.aiLastSeg[i] = findSegment(race.segments, car.z).index;
        });
      }
    }
    // Hold AI on the grid during countdown
    placeOpponents(race.cars, race.segments);
    return { countdown: Math.max(1, race.countdown) };
  }

  if (race.goFlash > 0) race.goFlash = Math.max(0, race.goFlash - dt);

  race.simMs += dt * 1000;
  updatePlayer(race.player, race.segments, race.trackLength, dt, input);
  updateOpponents(race.cars, race.segments, race.trackLength, race.player, dt);
  resolvePlayerCollisions(race.player, race.cars, race.trackLength, dt);
  updateLapLogic(race, race.simMs);
  updateAiLaps(race);
  updatePosition(race);

  return {
    done: race.finished,
    racing: true,
  };
}

export function drawRace(ctx, race, inputSteer) {
  renderWorld(ctx, {
    width: VIEW.width,
    height: VIEW.height,
    segments: race.segments,
    trackLength: race.trackLength,
    player: race.player,
    cars: race.cars,
    maxSpeed: PLAYER.maxSpeed,
    inputSteer,
  });
}

export function hudSnapshot(race) {
  const speedKmh = Math.round((race.player.speed / PLAYER.maxSpeed) * 280);
  return {
    speed: speedKmh,
    lap: `${Math.min(race.lap, race.lapsTotal)}/${race.lapsTotal}`,
    position: ordinal(race.position),
    lapTime: formatTime(race.currentLapMs),
    best: race.bestLapMs == null ? '—' : formatTime(race.bestLapMs),
    totalMs: race.totalMs,
    bestLapMs: race.bestLapMs,
    phase: race.phase,
    countdown: race.countdown,
    goFlash: race.goFlash,
  };
}
