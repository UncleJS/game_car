// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { initDb, getTopScores, saveScore, closeDb } = require('./db');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const SHUTDOWN_TIMEOUT_MS = 5_000;

// Build the CSP from public/index.html at startup, so edits to the inline
// theme script never leave a stale hash behind.
function buildCsp() {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const hashes = [];
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = scriptRe.exec(html)) !== null) {
    const attrs = m[1];
    const body = m[2];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const digest = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
    hashes.push(`'sha256-${digest}'`);
  }
  const hasInlineStyle = /<style[\s>]/i.test(html) || /\sstyle\s*=/i.test(html);

  return [
    "default-src 'self'",
    `script-src ${["'self'", ...hashes].join(' ')}`,
    `style-src 'self'${hasInlineStyle ? " 'unsafe-inline'" : ''}`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const CSP = buildCsp();

// Tiny fixed-window rate limiter keyed by client IP (no proxy in front, so
// req.ip is the socket address; 'trust proxy' is intentionally left off).
function rateLimit({ max, windowMs }) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ error: 'Too many requests, try again later' });
    }
    next();
  };
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /\p{Cc}/u;

initDb();

const app = express();
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': CSP,
  });
  next();
});

app.use(express.json({ limit: '16kb' }));

app.get('/api/scores', (_req, res) => {
  res.json(getTopScores(10));
});

app.post(
  '/api/scores',
  rateLimit({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS }),
  (req, res) => {
    const playerName = String(req.body?.playerName ?? '').trim();
    const totalMs = Math.round(Number(req.body?.totalMs));
    const bestLapMs = Math.round(Number(req.body?.bestLapMs));

    if (!playerName || playerName.length > 24) {
      return res.status(400).json({ error: 'playerName must be 1–24 characters' });
    }
    if (CONTROL_CHARS.test(playerName)) {
      return res.status(400).json({ error: 'playerName contains invalid characters' });
    }
    if (!Number.isFinite(totalMs) || totalMs < 1000 || totalMs > 3_600_000) {
      return res.status(400).json({ error: 'totalMs out of range' });
    }
    if (!Number.isFinite(bestLapMs) || bestLapMs < 500 || bestLapMs > totalMs) {
      return res.status(400).json({ error: 'bestLapMs out of range' });
    }

    const result = saveScore({ playerName, totalMs, bestLapMs });
    res.status(201).json({ ok: true, ...result });
  }
);

// Unknown API paths get a JSON 404, not the SPA shell.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(express.static(PUBLIC_DIR));

// SPA fallback (Express 5 / path-to-regexp v8 wildcard syntax).
app.get('/{*splat}', (_req, res) => {
  res.sendFile(INDEX_HTML);
});

// JSON error handler; Express 5 forwards rejected promises here too.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }
  const status = Number(err?.status || err?.statusCode);
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: err.expose ? err.message : 'Bad request' });
  }
  console.error(`${req.method} ${req.originalUrl} failed`, err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, '0.0.0.0', (err) => {
  // Express 5 hands listen errors (e.g. EADDRINUSE) to this callback instead of throwing.
  if (err) {
    console.error(`listen on port ${PORT} failed`, err);
    process.exit(1);
  }
  console.log(`game_car listening on http://0.0.0.0:${PORT}`);
});

// Node runs as PID 1 in the container, so handle signals explicitly.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`shutting down (${signal})`);

  const force = setTimeout(() => {
    console.error('forced exit after shutdown timeout');
    try {
      closeDb();
    } catch {
      /* ignore */
    }
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();

  server.close((err) => {
    if (err) console.error('server.close failed', err);
    try {
      closeDb();
    } catch (dbErr) {
      console.error('closeDb failed', dbErr);
    }
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
