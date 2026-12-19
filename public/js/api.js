// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 UncleJS

export async function fetchScores() {
  const res = await fetch('/api/scores');
  if (!res.ok) {
    throw new Error('Could not load scores');
  }
  return res.json();
}

export async function submitScore({ playerName, totalMs, bestLapMs }) {
  const res = await fetch('/api/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerName, totalMs, bestLapMs }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not save score');
  }
  return data;
}
