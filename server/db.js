'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'scores.db');

let db;

function initDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS race_results (
      id INTEGER PRIMARY KEY,
      player_name TEXT NOT NULL,
      total_ms INTEGER NOT NULL,
      best_lap_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lap_records (
      id INTEGER PRIMARY KEY,
      player_name TEXT NOT NULL,
      lap_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_race_total ON race_results(total_ms);
    CREATE INDEX IF NOT EXISTS idx_lap_ms ON lap_records(lap_ms);
  `);
  return db;
}

function getDb() {
  if (!db) initDb();
  return db;
}

function getTopScores(limit = 10) {
  const database = getDb();
  const races = database
    .prepare(
      `SELECT id, player_name AS playerName, total_ms AS totalMs,
              best_lap_ms AS bestLapMs, created_at AS createdAt
       FROM race_results
       ORDER BY total_ms ASC
       LIMIT ?`
    )
    .all(limit);

  const laps = database
    .prepare(
      `SELECT id, player_name AS playerName, lap_ms AS lapMs,
              created_at AS createdAt
       FROM lap_records
       ORDER BY lap_ms ASC
       LIMIT ?`
    )
    .all(limit);

  return { races, laps };
}

function saveScore({ playerName, totalMs, bestLapMs }) {
  const database = getDb();
  const insertRace = database.prepare(
    `INSERT INTO race_results (player_name, total_ms, best_lap_ms)
     VALUES (?, ?, ?)`
  );
  const insertLap = database.prepare(
    `INSERT INTO lap_records (player_name, lap_ms)
     VALUES (?, ?)`
  );

  const tx = database.transaction(() => {
    const raceInfo = insertRace.run(playerName, totalMs, bestLapMs);
    const lapInfo = insertLap.run(playerName, bestLapMs);
    return {
      raceId: Number(raceInfo.lastInsertRowid),
      lapId: Number(lapInfo.lastInsertRowid),
    };
  });

  return tx();
}

module.exports = {
  initDb,
  getTopScores,
  saveScore,
};
