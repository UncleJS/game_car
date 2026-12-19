// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

import { sampleInput, endInputFrame, resetInput, setRaceActive } from './input.js';
import { createRace, stepRace, drawRace, hudSnapshot, formatTime, pauseRace } from './race.js';
import { VIEW } from './render.js';
import { fetchScores, submitScore } from './api.js';

const THEME_KEY = 'apex-drift-theme';
const SETTINGS_KEY = 'apex-drift-settings';

const screens = {
  title: document.getElementById('screen-title'),
  race: document.getElementById('screen-race'),
  finish: document.getElementById('screen-finish'),
  scores: document.getElementById('screen-scores'),
};

const els = {
  themeToggle: document.getElementById('theme-toggle'),
  btnStart: document.getElementById('btn-start'),
  btnScores: document.getElementById('btn-scores'),
  btnScoresBack: document.getElementById('btn-scores-back'),
  btnSubmit: document.getElementById('btn-submit'),
  btnRaceAgain: document.getElementById('btn-race-again'),
  btnFinishMenu: document.getElementById('btn-finish-menu'),
  canvas: document.getElementById('game-canvas'),
  lapsPicker: document.getElementById('laps-picker'),
  lengthPicker: document.getElementById('length-picker'),
  countdown: document.getElementById('countdown'),
  pauseOverlay: document.getElementById('pause-overlay'),
  hudSpeed: document.getElementById('hud-speed'),
  hudLap: document.getElementById('hud-lap'),
  hudPos: document.getElementById('hud-pos'),
  hudLapTime: document.getElementById('hud-lap-time'),
  hudBest: document.getElementById('hud-best'),
  finishSummary: document.getElementById('finish-summary'),
  finishStatus: document.getElementById('finish-status'),
  playerName: document.getElementById('player-name'),
  listRaces: document.getElementById('list-races'),
  listLaps: document.getElementById('list-laps'),
  scoresStatus: document.getElementById('scores-status'),
};

const ctx = els.canvas.getContext('2d', { alpha: false });

let activeScreen = 'title';
let race = null;
let raf = 0;
let lastTs = 0;
let scoreSaved = false;
let saving = false;
let starting = false;
const hudCache = new Map();

const settings = loadSettings();

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function loadSettings() {
  const defaults = { laps: 3, lengthMul: 1 };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      laps: clampInt(parsed.laps, 1, 10, defaults.laps),
      lengthMul: clampInt(parsed.lengthMul, 1, 10, defaults.lengthMul),
    };
  } catch (_) {
    return defaults;
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (_) {
    /* ignore */
  }
}

function buildPicker(container, values, labels, current, onPick) {
  container.innerHTML = '';
  values.forEach((value, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (value === current ? ' is-active' : '');
    btn.setAttribute('aria-pressed', value === current ? 'true' : 'false');
    btn.textContent = labels[i];
    btn.dataset.value = String(value);
    btn.addEventListener('click', () => onPick(value));
    container.appendChild(btn);
  });
}

function refreshPickers() {
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  buildPicker(
    els.lapsPicker,
    nums,
    nums.map(String),
    settings.laps,
    (v) => {
      settings.laps = v;
      saveSettings();
      refreshPickers();
    }
  );
  buildPicker(
    els.lengthPicker,
    nums,
    nums.map((n) => `${n}×`),
    settings.lengthMul,
    (v) => {
      settings.lengthMul = v;
      saveSettings();
      refreshPickers();
    }
  );
}

function setThemeLabel() {
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = theme === 'dark' ? 'light' : 'dark';
  els.themeToggle.textContent = next === 'light' ? 'Light' : 'Dark';
  // Accessible name contains the visible text (WCAG label-in-name)
  els.themeToggle.setAttribute('aria-label', `Switch to ${next} theme`);
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (_) {
    /* ignore */
  }
  setThemeLabel();
}

function showScreen(name) {
  activeScreen = name;
  // Drop presses from the previous screen so a stale Enter cannot act here
  resetInput();
  setRaceActive(name === 'race');
  for (const [key, el] of Object.entries(screens)) {
    const on = key === name;
    el.hidden = !on;
    el.classList.toggle('screen-active', on);
  }
}

/** Write to the DOM only when the value changed. */
function setText(el, value) {
  if (hudCache.get(el) === value) return;
  hudCache.set(el, value);
  el.textContent = value;
}

function setHidden(el, hidden) {
  if (el.hidden !== hidden) el.hidden = hidden;
}

function updateHud() {
  if (!race) return;
  const snap = hudSnapshot(race);
  setText(els.hudSpeed, String(snap.speed));
  setText(els.hudLap, snap.lap);
  setText(els.hudPos, snap.position);
  setText(els.hudLapTime, snap.lapTime);
  setText(els.hudBest, snap.best);

  const showCountdown = snap.phase === 'countdown';
  const showGo = snap.phase === 'racing' && snap.goFlash > 0;
  if (showCountdown) {
    setHidden(els.countdown, false);
    setText(els.countdown, String(snap.countdown));
  } else if (showGo) {
    setHidden(els.countdown, false);
    setText(els.countdown, 'GO');
  } else {
    setHidden(els.countdown, true);
    setText(els.countdown, '');
  }

  setHidden(els.pauseOverlay, snap.phase !== 'paused');
}

/** Scale the backing store by devicePixelRatio (max 2); draw in logical VIEW units. */
function setupCanvas() {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const w = Math.round(VIEW.width * dpr);
  const h = Math.round(VIEW.height * dpr);
  if (els.canvas.width !== w || els.canvas.height !== h) {
    els.canvas.width = w;
    els.canvas.height = h;
  }
  ctx.setTransform(w / VIEW.width, 0, 0, h / VIEW.height, 0, 0);
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  lastTs = 0;
}

function startRace() {
  if (starting || activeScreen === 'race') return;
  starting = true;
  try {
    stopLoop();
    race = createRace({
      laps: settings.laps,
      lengthMul: settings.lengthMul,
    });
    scoreSaved = false;
    saving = false;
    hudCache.clear();
    setupCanvas();
    els.finishStatus.textContent = '';
    els.finishStatus.className = 'status-msg';
    els.btnSubmit.disabled = false;
    els.playerName.value = els.playerName.value || 'RACER';
    showScreen('race');
    lastTs = 0;
    raf = requestAnimationFrame(frame);
  } finally {
    starting = false;
  }
}

function openFinish() {
  stopLoop();
  const best = race.bestLapMs ?? race.currentLapMs;
  if (race.bestLapMs == null) race.bestLapMs = best;
  els.finishSummary.textContent = `Total ${formatTime(race.totalMs)} · Best lap ${formatTime(race.bestLapMs)} · Finished ${hudSnapshot(race).position}`;
  showScreen('finish');
  try {
    els.playerName.focus();
    els.playerName.select();
  } catch (_) {
    /* ignore */
  }
}

function frame(ts) {
  if (!race) {
    raf = 0;
    return;
  }
  raf = requestAnimationFrame(frame);

  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  dt = Math.min(0.05, dt);

  try {
    const input = sampleInput();
    endInputFrame();
    const status = stepRace(race, dt, input);
    if (status.paused) {
      updateHud();
      return;
    }
    drawRace(ctx, race, input.steer);
    updateHud();

    if (status.done) {
      openFinish();
    }
  } catch (err) {
    console.error('Race frame failed', err);
    stopLoop();
    showScreen('title');
  }
}

async function loadScores() {
  els.scoresStatus.textContent = 'Loading…';
  els.scoresStatus.className = 'status-msg';
  els.listRaces.innerHTML = '';
  els.listLaps.innerHTML = '';
  try {
    const data = await fetchScores();
    if (!data.races?.length) {
      els.listRaces.innerHTML = '<li>No race times yet</li>';
    } else {
      els.listRaces.innerHTML = data.races
        .map(
          (r) =>
            `<li><strong>${escapeHtml(r.playerName)}</strong> — ${formatTime(r.totalMs)} <span>(lap ${formatTime(r.bestLapMs)})</span></li>`
        )
        .join('');
    }
    if (!data.laps?.length) {
      els.listLaps.innerHTML = '<li>No lap records yet</li>';
    } else {
      els.listLaps.innerHTML = data.laps
        .map(
          (r) =>
            `<li><strong>${escapeHtml(r.playerName)}</strong> — ${formatTime(r.lapMs)}</li>`
        )
        .join('');
    }
    els.scoresStatus.textContent = '';
  } catch (err) {
    els.scoresStatus.textContent = err.message || 'Failed to load scores';
    els.scoresStatus.className = 'status-msg is-error';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function onSubmitScore() {
  if (!race || scoreSaved || saving) return;
  saving = true;
  const playerName = els.playerName.value.trim() || 'RACER';
  els.playerName.value = playerName;
  els.btnSubmit.disabled = true;
  els.finishStatus.textContent = 'Saving…';
  els.finishStatus.className = 'status-msg';
  try {
    await submitScore({
      playerName,
      totalMs: Math.round(race.totalMs),
      bestLapMs: Math.round(race.bestLapMs || race.currentLapMs),
    });
    scoreSaved = true;
    saving = false;
    els.finishStatus.textContent = 'Score saved';
    els.finishStatus.className = 'status-msg is-ok';
  } catch (err) {
    saving = false;
    els.btnSubmit.disabled = false;
    els.finishStatus.textContent = err.message || 'Save failed';
    els.finishStatus.className = 'status-msg is-error';
  }
}

els.canvas.setAttribute('tabindex', '0');
els.canvas.addEventListener('click', () => els.canvas.focus());

els.themeToggle.addEventListener('click', toggleTheme);
els.btnStart.addEventListener('click', () => {
  startRace();
  requestAnimationFrame(() => els.canvas.focus());
});
els.btnScores.addEventListener('click', async () => {
  showScreen('scores');
  await loadScores();
});
els.btnScoresBack.addEventListener('click', () => showScreen('title'));
els.btnSubmit.addEventListener('click', onSubmitScore);
els.btnRaceAgain.addEventListener('click', () => startRace());
els.btnFinishMenu.addEventListener('click', () => {
  stopLoop();
  showScreen('title');
});

els.playerName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') onSubmitScore();
});

setThemeLabel();
refreshPickers();
showScreen('title');

// Auto-pause when the tab is hidden mid-race
document.addEventListener('visibilitychange', () => {
  if (document.hidden && race && activeScreen === 'race') {
    pauseRace(race);
    updateHud();
  }
});

// Menu navigation outside the race loop (keyboard Enter/Space, gamepad A/B)
setInterval(() => {
  if (activeScreen === 'race' || raf || starting) return;
  const input = sampleInput();
  endInputFrame();
  if (activeScreen === 'title') {
    if (input.confirm) startRace();
  } else if (activeScreen === 'finish') {
    if (input.back) {
      showScreen('title');
    } else if (input.confirm) {
      if (scoreSaved) startRace();
      else if (!saving) onSubmitScore();
    }
  } else if (activeScreen === 'scores') {
    if (input.confirm || input.back) showScreen('title');
  }
}, 100);
