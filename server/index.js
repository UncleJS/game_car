'use strict';

const path = require('path');
const express = require('express');
const { initDb, getTopScores, saveScore } = require('./db');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

initDb();

const app = express();
app.use(express.json({ limit: '16kb' }));
app.use(express.static(PUBLIC_DIR));

app.get('/api/scores', (_req, res) => {
  try {
    res.json(getTopScores(10));
  } catch (err) {
    console.error('GET /api/scores failed', err);
    res.status(500).json({ error: 'Failed to load scores' });
  }
});

app.post('/api/scores', (req, res) => {
  try {
    const playerName = String(req.body?.playerName ?? '').trim();
    const totalMs = Number(req.body?.totalMs);
    const bestLapMs = Number(req.body?.bestLapMs);

    if (!playerName || playerName.length > 24) {
      return res.status(400).json({ error: 'playerName must be 1–24 characters' });
    }
    if (!Number.isFinite(totalMs) || totalMs < 1000 || totalMs > 3_600_000) {
      return res.status(400).json({ error: 'totalMs out of range' });
    }
    if (!Number.isFinite(bestLapMs) || bestLapMs < 500 || bestLapMs > totalMs) {
      return res.status(400).json({ error: 'bestLapMs out of range' });
    }

    const result = saveScore({ playerName, totalMs, bestLapMs });
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    console.error('POST /api/scores failed', err);
    res.status(500).json({ error: 'Failed to save score' });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`game_car listening on http://0.0.0.0:${PORT}`);
});
