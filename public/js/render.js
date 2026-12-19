// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

import { ROAD, projectSegment, findSegment, COLORS } from './track.js';

const DRAW_DISTANCE = 160;
const CAMERA_HEIGHT = 1000;
const CAMERA_DEPTH = 0.84;
const MIN_DRAW_Z = 20; // below this, projected width explodes and can hang the tab
const MAX_SCALE = 2.5;

/** Logical drawing size; the backing store may be scaled by devicePixelRatio. */
export const VIEW = { width: 960, height: 540 };

let viewHeight = VIEW.height;
let skyCache = null;

function skyGradient(ctx, height) {
  if (!skyCache || skyCache.ctx !== ctx || skyCache.height !== height) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, COLORS.sky.top);
    grad.addColorStop(1, COLORS.sky.bottom);
    skyCache = { ctx, height, grad };
  }
  return skyCache.grad;
}

function rumbleWidth(projectedRoadWidth, lanes) {
  return projectedRoadWidth / Math.max(6, 2 * lanes);
}

function laneMarkerWidth(projectedRoadWidth, lanes) {
  return projectedRoadWidth / Math.max(32, 8 * lanes);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  if (![x1, y1, x2, y2, x3, y3, x4, y4].every(Number.isFinite)) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawRoadSegment(ctx, width, lanes, x1, y1, w1, x2, y2, w2, color) {
  if (![x1, y1, w1, x2, y2, w2].every(Number.isFinite)) return;
  // Hard clamp — oversized fills are a common Chromium hang
  const maxW = width * 1.6;
  w1 = Math.min(Math.abs(w1), maxW);
  w2 = Math.min(Math.abs(w2), maxW);
  y1 = Math.min(Math.max(y1, -heightPad(heightOf(ctx))), heightOf(ctx) + heightPad(heightOf(ctx)));
  y2 = Math.min(Math.max(y2, -heightPad(heightOf(ctx))), heightOf(ctx) + heightPad(heightOf(ctx)));

  const r1 = rumbleWidth(w1, lanes);
  const r2 = rumbleWidth(w2, lanes);
  const l1 = laneMarkerWidth(w1, lanes);
  const l2 = laneMarkerWidth(w2, lanes);

  const grassH = y1 - y2;
  if (Number.isFinite(grassH) && Math.abs(grassH) < heightOf(ctx) * 2) {
    ctx.fillStyle = color.grass;
    ctx.fillRect(0, y2, width, grassH);
  }

  polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, color.rumble);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, color.rumble);
  polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, color.road);

  if (color.lane) {
    const lanew1 = (w1 * 2) / lanes;
    const lanew2 = (w2 * 2) / lanes;
    let lanex1 = x1 - w1 + lanew1;
    let lanex2 = x2 - w2 + lanew2;
    for (let lane = 1; lane < lanes; lanex1 += lanew1, lanex2 += lanew2, lane++) {
      polygon(
        ctx,
        lanex1 - l1 / 2,
        y1,
        lanex1 + l1 / 2,
        y1,
        lanex2 + l2 / 2,
        y2,
        lanex2 - l2 / 2,
        y2,
        color.lane
      );
    }
  }
}

function heightOf() {
  return viewHeight;
}

function heightPad(h) {
  return h;
}

function clampScale(scale, max = MAX_SCALE) {
  if (!Number.isFinite(scale) || scale <= 0) return 0;
  return Math.min(scale, max);
}

function drawTree(ctx, x, y, scale) {
  scale = clampScale(scale, 1.8);
  if (!scale || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const h = 180 * scale;
  const w = 70 * scale;
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(x - w * 0.12, y - h * 0.35, w * 0.24, h * 0.35);
  ctx.fillStyle = '#1f7a3a';
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w * 0.55, y - h * 0.35);
  ctx.lineTo(x - w * 0.55, y - h * 0.35);
  ctx.closePath();
  ctx.fill();
}

function drawBillboard(ctx, x, y, scale) {
  scale = clampScale(scale, 1.5);
  if (!scale || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const w = 160 * scale;
  const h = 90 * scale;
  ctx.fillStyle = '#222';
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = '#ff6b2c';
  ctx.fillRect(x - w * 0.4, y - h * 0.75, w * 0.8, h * 0.45);
  ctx.fillStyle = '#111';
  ctx.fillRect(x - 4 * scale, y - h * 0.05, 8 * scale, h * 0.4);
}

/** Start/finish gantry spanning the road. */
function drawBridge(ctx, x, y, scale, roadHalfW) {
  scale = clampScale(scale, 2.2);
  if (!scale || !Number.isFinite(x) || !Number.isFinite(y)) return;

  const span = Math.max((roadHalfW || 80) * 2.35, 220 * scale);
  const pillarW = Math.max(10, 16 * scale);
  const pillarH = Math.max(40, 130 * scale);
  const deckH = Math.max(10, 26 * scale);
  const left = x - span / 2;
  const right = x + span / 2 - pillarW;
  const top = y - pillarH;

  // Pillar shadows
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(left + 4 * scale, y - 6 * scale, pillarW, 10 * scale);
  ctx.fillRect(right + 4 * scale, y - 6 * scale, pillarW, 10 * scale);

  // Pillars
  ctx.fillStyle = '#6a7380';
  ctx.fillRect(left, top, pillarW, pillarH);
  ctx.fillRect(right, top, pillarW, pillarH);
  ctx.fillStyle = '#4e5660';
  ctx.fillRect(left + pillarW * 0.65, top, pillarW * 0.35, pillarH);
  ctx.fillRect(right, top, pillarW * 0.35, pillarH);

  // Deck / crossbeam
  ctx.fillStyle = '#2c3340';
  ctx.fillRect(left, top, span, deckH);
  ctx.fillStyle = '#1a2030';
  ctx.fillRect(left, top + deckH * 0.75, span, deckH * 0.25);

  // START / FINISH banner
  const bannerW = span * 0.62;
  const bannerX = x - bannerW / 2;
  const bannerY = top + deckH * 0.12;
  const bannerH = deckH * 0.7;
  ctx.fillStyle = '#ff6b2c';
  ctx.fillRect(bannerX, bannerY, bannerW, bannerH);
  ctx.fillStyle = '#fff6f0';
  ctx.font = `bold ${Math.max(10, Math.floor(18 * scale))}px Bahnschrift, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (bannerH > 8 && bannerW > 40) {
    ctx.fillText('START / FINISH', x, bannerY + bannerH / 2);
  }

  // Checkered strip under banner
  const cell = Math.max(4, 8 * scale);
  const stripY = top + deckH;
  for (let i = 0; i < Math.ceil(span / cell); i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f2f2f2' : '#1a1a1a';
    ctx.fillRect(left + i * cell, stripY, cell, Math.max(3, 5 * scale));
  }
}

function drawCarSprite(ctx, x, y, scale, color, steer = 0) {
  scale = clampScale(scale, 1.2);
  if (!scale || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const w = 180 * scale;
  const h = 90 * scale;
  const lean = steer * 10 * scale;

  ctx.save();
  ctx.translate(x + lean, y);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w * 0.45, -h * 0.15);
  ctx.lineTo(-w * 0.2, -h * 0.7);
  ctx.lineTo(w * 0.2, -h * 0.7);
  ctx.lineTo(w * 0.45, -h * 0.15);
  ctx.lineTo(w * 0.4, 0);
  ctx.lineTo(-w * 0.4, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(20,30,45,0.85)';
  ctx.fillRect(-w * 0.18, -h * 0.62, w * 0.36, h * 0.28);

  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(-w * 0.34, -h * 0.22, w * 0.12, h * 0.08);
  ctx.fillRect(w * 0.22, -h * 0.22, w * 0.12, h * 0.08);

  ctx.fillStyle = '#111';
  ctx.fillRect(-w * 0.42, -h * 0.08, w * 0.14, h * 0.12);
  ctx.fillRect(w * 0.28, -h * 0.08, w * 0.14, h * 0.12);

  ctx.restore();
}

function interpolate(a, b, percent) {
  return a + (b - a) * percent;
}

export function renderWorld(ctx, state) {
  const { width, height, segments, trackLength, player, cars = [], maxSpeed, inputSteer } = state;
  const baseSegment = findSegment(segments, player.z);
  const basePercent = ((player.z % ROAD.segmentLength) + ROAD.segmentLength) % ROAD.segmentLength / ROAD.segmentLength;
  const playerY = interpolate(baseSegment.p1.world.y, baseSegment.p2.world.y, basePercent);
  // Camera at player depth (classic OutRun); car sprite is overlaid separately
  const cameraZ = player.z;

  viewHeight = height || VIEW.height;
  ctx.fillStyle = skyGradient(ctx, height);
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(8, 14, 22, 0.4)';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.4);
  for (let i = 0; i <= width; i += 48) {
    ctx.lineTo(i, height * 0.4 + Math.sin(i * 0.012 + player.z * 0.00015) * 16);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.fill();

  // Only segments projected this frame have fresh screen coordinates
  const projectedCount = Math.min(DRAW_DISTANCE, segments.length);

  let maxY = height;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);

  for (let n = 0; n < projectedCount; n++) {
    const idx = (baseSegment.index + n) % segments.length;
    const seg = segments[idx];
    const looped = idx < baseSegment.index;
    const cz = cameraZ - (looped ? trackLength : 0);

    projectSegment(seg, player.x * ROAD.width - x, playerY + CAMERA_HEIGHT, cz, CAMERA_DEPTH, width, height);

    x += dx;
    dx += seg.curve;
    seg.clip = maxY;

    if (
      seg.p1.camera.z <= MIN_DRAW_Z ||
      seg.p2.camera.z <= MIN_DRAW_Z ||
      seg.p2.screen.y >= maxY ||
      seg.p2.screen.y >= seg.p1.screen.y
    ) {
      continue;
    }

    drawRoadSegment(
      ctx,
      width,
      ROAD.lanes,
      seg.p1.screen.x,
      seg.p1.screen.y,
      seg.p1.screen.w,
      seg.p2.screen.x,
      seg.p2.screen.y,
      seg.p2.screen.w,
      seg.color
    );

    maxY = seg.p2.screen.y;
  }

  for (let n = projectedCount - 1; n > 0; n--) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    if (!seg.p1.camera || seg.p1.camera.z <= MIN_DRAW_Z) continue;

    for (const spr of seg.sprites) {
      if (spr.source === 'bridge') continue; // drawn above cars
      const sy = seg.p1.screen.y;
      if (!Number.isFinite(sy) || sy > seg.clip) continue;
      const scale = clampScale(seg.p1.scale * 1200, 1.8);
      if (!scale) continue;
      const sx = seg.p1.screen.x + seg.p1.screen.w * spr.offset;
      if (!Number.isFinite(sx)) continue;
      if (spr.source === 'tree') drawTree(ctx, sx, sy, scale);
      else drawBillboard(ctx, sx, sy, scale * 0.85);
    }
  }

  // Draw AI cars farthest→nearest
  const carsToDraw = [];
  for (const car of cars) {
    let dz = car.z - player.z;
    while (dz < 0) dz += trackLength;
    while (dz >= trackLength) dz -= trackLength;
    if (dz < MIN_DRAW_Z) continue;
    const segOffset =
      (findSegment(segments, car.z).index - baseSegment.index + segments.length) % segments.length;
    if (segOffset >= projectedCount) continue;
    carsToDraw.push({ car, dz });
  }
  carsToDraw.sort((a, b) => b.dz - a.dz);

  for (const { car } of carsToDraw) {
    const seg = findSegment(segments, car.z);
    if (!seg.p1?.screen || !seg.p2?.screen) continue;
    if (!seg.p1.camera || seg.p1.camera.z <= MIN_DRAW_Z) continue;

    const percent = car.percent;
    const roadW = interpolate(seg.p1.screen.w, seg.p2.screen.w, percent);
    const scale = clampScale(Math.max(0.12, (roadW / 160) * 0.7), 1.6);
    if (!scale || roadW < 3) continue;

    const sx = interpolate(seg.p1.screen.x, seg.p2.screen.x, percent) + roadW * car.x;
    const sy = interpolate(seg.p1.screen.y, seg.p2.screen.y, percent);
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
    if (typeof seg.clip === 'number' && sy > seg.clip + 6) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, 75 * scale, 16 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    drawCarSprite(ctx, sx, sy, scale, car.color, car.steer || 0);
  }

  // Gantry above the road/cars so it reads as a bridge over the start/finish
  for (let n = projectedCount - 1; n > 0; n--) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    if (!seg.p1?.camera || seg.p1.camera.z <= MIN_DRAW_Z) continue;
    if (!seg.sprites.some((s) => s.source === 'bridge')) continue;
    const sy = seg.p1.screen.y;
    if (!Number.isFinite(sy)) continue;
    const scale = clampScale(Math.max(0.2, (seg.p1.screen.w / 120) * 0.9), 2.4);
    if (!scale || seg.p1.screen.w < 8) continue;
    drawBridge(ctx, seg.p1.screen.x, sy, scale, seg.p1.screen.w);
  }

  const bounce = (Math.random() * 2 - 1) * 1.2 * (player.speed / Math.max(1, maxSpeed));
  drawCarSprite(ctx, width / 2, height - 18 + bounce, 0.55, '#ff6b2c', inputSteer || 0);
}
