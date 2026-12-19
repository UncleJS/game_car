// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

export const ROAD = {
  width: 2000,
  segmentLength: 200,
  rumbleLength: 3,
  lanes: 3,
  totalLaps: 3,
};

export const COLORS = {
  sky: { top: '#1a2740', bottom: '#6a8fb8' },
  light: {
    road: '#3a3f48',
    grass: '#2d6b3a',
    rumble: '#e8e8e8',
    lane: '#ffffff',
  },
  dark: {
    road: '#32363e',
    grass: '#255c32',
    rumble: '#c42828',
    lane: '#3a3f48',
  },
  start: {
    road: '#3a3f48',
    grass: '#2d6b3a',
    rumble: '#ffffff',
    lane: '#ffffff',
  },
};

export function project(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, roadWidth) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;

  if (p.camera.z <= cameraDepth) {
    p.screen.scale = 0;
    p.scale = 0;
    p.screen.x = width / 2;
    p.screen.y = height;
    p.screen.w = 0;
    return;
  }

  p.screen.scale = cameraDepth / p.camera.z;
  p.scale = p.screen.scale;
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * roadWidth * width) / 2);

  if (!Number.isFinite(p.screen.x)) p.screen.x = width / 2;
  if (!Number.isFinite(p.screen.y)) p.screen.y = height;
  if (!Number.isFinite(p.screen.w) || p.screen.w < 0) p.screen.w = 0;
  if (!Number.isFinite(p.scale)) p.scale = 0;
}

function rumbleIsDark(n) {
  return Math.floor(n / ROAD.rumbleLength) % 2;
}

function easeIn(a, b, percent) {
  return a + (b - a) * percent * percent;
}

function easeInOut(a, b, percent) {
  return a + (b - a) * (-Math.cos(percent * Math.PI) / 2 + 0.5);
}

const trackCache = new Map();

export function invalidateTrackCache() {
  trackCache.clear();
}

function cloneSegmentTemplate(src, index) {
  return {
    index,
    p1: {
      world: { x: 0, y: src.p1.world.y, z: index * ROAD.segmentLength },
      camera: {},
      screen: {},
    },
    p2: {
      world: { x: 0, y: src.p2.world.y, z: (index + 1) * ROAD.segmentLength },
      camera: {},
      screen: {},
    },
    curve: src.curve,
    sprites: src.sprites.map((s) => ({ ...s })),
    cars: [],
    color: { ...src.color },
    checkpoint: false,
  };
}

/** Build the unit (1×) closed circuit. */
function buildUnitSegments() {
  const segments = [];

  const lastY = () => (segments.length ? segments[segments.length - 1].p2.world.y : 0);

  const addSegment = (curve, y) => {
    const n = segments.length;
    segments.push({
      index: n,
      p1: {
        world: { x: 0, y: lastY(), z: n * ROAD.segmentLength },
        camera: {},
        screen: {},
      },
      p2: {
        world: { x: 0, y, z: (n + 1) * ROAD.segmentLength },
        camera: {},
        screen: {},
      },
      curve,
      sprites: [],
      cars: [],
      color: rumbleIsDark(n) ? COLORS.dark : COLORS.light,
      checkpoint: false,
    });
  };

  const addRoad = (enter, hold, leave, curve, y) => {
    const startY = lastY();
    const endY = startY + (Number(y) || 0) * ROAD.segmentLength;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n++) {
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n++) {
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  };

  const addStraight = (num) => addRoad(num, num, num, 0, 0);
  const addCurve = (num, curve, y = 0) => addRoad(num, num, num, curve, y);
  const addHill = (num, height) => addRoad(num, num, num, 0, height);

  addStraight(30);

  addHill(18, 6);
  addCurve(28, 4, 0);
  addStraight(12);
  addCurve(24, -5, -3);
  addHill(16, 8);
  addCurve(32, 6, 2);
  addStraight(18);
  addCurve(26, -4, 0);
  addHill(20, -5);
  addCurve(28, 5, 3);

  const elev = lastY();
  if (Math.abs(elev) > 0.5) {
    addHill(28, -elev / ROAD.segmentLength);
  }

  addStraight(32);

  const leftover = lastY();
  const blend = Math.min(48, segments.length - 1);
  if (Math.abs(leftover) > 0.01) {
    for (let i = 0; i < blend; i++) {
      const seg = segments[segments.length - blend + i];
      seg.p1.world.y = leftover * (1 - i / blend);
      seg.p2.world.y = leftover * (1 - (i + 1) / blend);
      seg.curve = 0;
    }
  }

  segments[0].p1.world.y = 0;
  segments[segments.length - 1].p2.world.y = 0;
  for (let i = 1; i < segments.length; i++) {
    segments[i].p1.world.y = segments[i - 1].p2.world.y;
  }
  segments[segments.length - 1].p2.world.y = 0;

  const flat = Math.min(20, Math.floor(segments.length / 5));
  for (let i = 0; i < flat; i++) {
    segments[i].curve = 0;
    segments[segments.length - 1 - i].curve = 0;
  }

  for (let i = 10; i < segments.length; i += 6) {
    if (i < 20 || i > segments.length - 20) continue;
    const side = i % 12 === 0 ? -1 : 1;
    segments[i].sprites.push({
      source: 'tree',
      offset: side * (1.15 + (i % 5) * 0.08),
    });
  }
  for (let i = 4; i < segments.length; i += 18) {
    if (i < 20 || i > segments.length - 20) continue;
    segments[i].sprites.push({
      source: 'billboard',
      offset: i % 36 === 4 ? -1.35 : 1.35,
    });
  }

  return segments;
}

function decorateStartFinish(segments) {
  const stripe = (seg, alt) => {
    seg.color = {
      road: rumbleIsDark(seg.index) ? COLORS.dark.road : COLORS.light.road,
      grass: seg.color.grass,
      rumble: alt ? '#ffffff' : '#c42828',
      lane: '#ffffff',
    };
  };
  for (let i = 0; i < ROAD.rumbleLength * 2; i++) {
    stripe(segments[i], i % 2 === 0);
    stripe(segments[segments.length - 1 - i], i % 2 === 0);
  }

  const bridgeIdx = Math.min(8, segments.length - 1);
  if (!segments[bridgeIdx].sprites.some((s) => s.source === 'bridge')) {
    segments[bridgeIdx].sprites.push({ source: 'bridge', offset: 0 });
  }

  const quarter = Math.floor(segments.length / 4);
  for (let i = 1; i <= 3; i++) {
    const idx = (quarter * i) % segments.length;
    segments[idx].checkpoint = true;
    segments[idx].color = {
      road: '#4a90d9',
      grass: segments[idx].color.grass,
      rumble: '#f0c040',
      lane: '#ffffff',
    };
  }
}

/**
 * @param {number} [lengthMul=1] Track length relative to the unit circuit (1–10).
 */
export function buildTrack(lengthMul = 1) {
  const mul = Math.max(1, Math.min(10, Math.round(Number(lengthMul) || 1)));

  const cached = trackCache.get(mul);
  if (cached) {
    for (const seg of cached.segments) seg.cars = [];
    return {
      segments: cached.segments,
      trackLength: cached.trackLength,
      lengthMul: mul,
    };
  }

  const unit = buildUnitSegments();
  let segments;

  if (mul === 1) {
    segments = unit;
  } else {
    segments = [];
    for (let copy = 0; copy < mul; copy++) {
      for (const src of unit) {
        const tmpl = {
          ...src,
          sprites:
            copy === 0 ? src.sprites : src.sprites.filter((s) => s.source !== 'bridge'),
        };
        segments.push(cloneSegmentTemplate(tmpl, segments.length));
      }
    }
    for (let i = 1; i < segments.length; i++) {
      segments[i].p1.world.y = segments[i - 1].p2.world.y;
    }
    segments[0].p1.world.y = 0;
    segments[segments.length - 1].p2.world.y = 0;
  }

  for (let i = 0; i < segments.length; i++) {
    segments[i].index = i;
    segments[i].checkpoint = false;
    segments[i].cars = [];
    segments[i].p1.world.z = i * ROAD.segmentLength;
    segments[i].p2.world.z = (i + 1) * ROAD.segmentLength;
  }

  decorateStartFinish(segments);

  const trackLength = segments.length * ROAD.segmentLength;
  const entry = { segments, trackLength, lengthMul: mul };
  trackCache.set(mul, entry);
  return entry;
}

export function findSegment(segments, z) {
  const len = segments.length;
  const zMod = ((z % (len * ROAD.segmentLength)) + len * ROAD.segmentLength) % (len * ROAD.segmentLength);
  const index = Math.floor(zMod / ROAD.segmentLength) % len;
  return segments[index];
}

export function projectSegment(segment, cameraX, cameraY, cameraZ, cameraDepth, width, height) {
  project(segment.p1, cameraX, cameraY, cameraZ, cameraDepth, width, height, ROAD.width);
  project(segment.p2, cameraX, cameraY, cameraZ, cameraDepth, width, height, ROAD.width);
}
