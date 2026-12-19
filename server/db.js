// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS
'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'scores.db');

// UTC, ISO 8601 with 'Z', second precision, e.g. 2026-11-08T14:05:09Z.
const UTC_NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%SZ','now')";
const TABLES = ['race_results', 'lap_records'];

let db;
let stmts;

function migrateCreatedColumn(database) {
  const migrate = database.transaction(() => {
    for (const table of TABLES) {
      const cols = database.prepare(`PRAGMA table_info(${table})`).all();
      const names = new Set(cols.map((c) => c.name));
      if (names.has('created_at') && !names.has('created_UTC')) {
        database.exec(`ALTER TABLE ${table} RENAME COLUMN created_at TO created_UTC`);
      }
      if (names.has('created_at') || names.has('created_UTC')) {
        // Old rows used datetime('now'): 'YYYY-MM-DD HH:MM:SS' (UTC, no zone marker).
        database.exec(
          `UPDATE ${table}
             SET created_UTC = strftime('%Y-%m-%dT%H:%M:%SZ', created_UTC)
           WHERE created_UTC NOT LIKE '%Z'
             AND strftime('%Y-%m-%dT%H:%M:%SZ', created_UTC) IS NOT NULL`
        );
      }
    }
  });
  migrate();
}

function initDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS race_results (
      id INTEGER PRIMARY KEY,
      player_name TEXT NOT NULL,
      total_ms INTEGER NOT NULL,
      best_lap_ms INTEGER NOT NULL,
      created_UTC TEXT NOT NULL DEFAULT (${UTC_NOW_SQL})
    );

    CREATE TABLE IF NOT EXISTS lap_records (
      id INTEGER PRIMARY KEY,
      player_name TEXT NOT NULL,
      lap_ms INTEGER NOT NULL,
      created_UTC TEXT NOT NULL DEFAULT (${UTC_NOW_SQL})
    );

    CREATE INDEX IF NOT EXISTS idx_race_total ON race_results(total_ms);
    CREATE INDEX IF NOT EXISTS idx_lap_ms ON lap_records(lap_ms);
  `);

  migrateCreatedColumn(db);

  // Migrated tables keep their old datetime('now') default (SQLite cannot
  // ALTER a default), so always insert created_UTC explicitly.
  stmts = {
    topRaces: db.prepare(
      `SELECT id, player_name AS playerName, total_ms AS totalMs,
              best_lap_ms AS bestLapMs, created_UTC AS createdAt
       FROM race_results
       ORDER BY total_ms ASC
       LIMIT ?`
    ),
    topLaps: db.prepare(
      `SELECT id, player_name AS playerName, lap_ms AS lapMs,
              created_UTC AS createdAt
       FROM lap_records
       ORDER BY lap_ms ASC
       LIMIT ?`
    ),
    insertRace: db.prepare(
      `INSERT INTO race_results (player_name, total_ms, best_lap_ms, created_UTC)
       VALUES (?, ?, ?, ?)`
    ),
    insertLap: db.prepare(
      `INSERT INTO lap_records (player_name, lap_ms, created_UTC)
       VALUES (?, ?, ?)`
    ),
  };
  stmts.saveTx = db.transaction(({ playerName, totalMs, bestLapMs }) => {
    const createdUtc = utcNowIso();
    const raceInfo = stmts.insertRace.run(playerName, totalMs, bestLapMs, createdUtc);
    const lapInfo = stmts.insertLap.run(playerName, bestLapMs, createdUtc);
    return {
      raceId: Number(raceInfo.lastInsertRowid),
      lapId: Number(lapInfo.lastInsertRowid),
    };
  });

  return db;
}

function utcNowIso() {
  // 2026-11-08T14:05:09.123Z -> 2026-11-08T14:05:09Z
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function ensureDb() {
  if (!db) initDb();
}

function getTopScores(limit = 10) {
  ensureDb();
  return {
    races: stmts.topRaces.all(limit),
    laps: stmts.topLaps.all(limit),
  };
}

function saveScore({ playerName, totalMs, bestLapMs }) {
  ensureDb();
  return stmts.saveTx({ playerName, totalMs, bestLapMs });
}

function closeDb() {
  if (!db) return;
  try {
    db.close();
  } finally {
    db = undefined;
    stmts = undefined;
  }
}

module.exports = {
  initDb,
  getTopScores,
  saveScore,
  closeDb,
};
