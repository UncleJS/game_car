const DEADZONE = 0.18;
const EDGE_COOLDOWN_MS = 450;

const keys = new Set();
const pressedOnce = new Set();

const edgeState = {
  a: { latched: false, readyAt: 0 },
  b: { latched: false, readyAt: 0 },
  start: { latched: false, readyAt: 0 },
};

function applyDeadzone(value) {
  return Math.abs(value) < DEADZONE ? 0 : value;
}

function onKeyDown(e) {
  if (e.repeat) return;
  keys.add(e.code);
  // Also track by key for layouts where code differs
  if (e.key) keys.add(`key:${e.key.toLowerCase()}`);
  pressedOnce.add(e.code);
  if (
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) ||
    e.code === 'KeyP' ||
    e.code === 'Escape'
  ) {
    e.preventDefault();
  }
}

function onKeyUp(e) {
  keys.delete(e.code);
  if (e.key) keys.delete(`key:${e.key.toLowerCase()}`);
}

window.addEventListener('keydown', onKeyDown, true);
window.addEventListener('keyup', onKeyUp, true);

function keyHeld(code) {
  return keys.has(code);
}

function keyCharHeld(ch) {
  return keys.has(`key:${ch}`);
}

function consumePressed(code) {
  const hit = pressedOnce.has(code);
  pressedOnce.delete(code);
  return hit;
}

function endFrame() {
  pressedOnce.clear();
}

function getGamepad() {
  const pads = navigator.getGamepads?.() || [];
  for (const pad of pads) {
    if (pad && pad.connected) return pad;
  }
  return null;
}

function buttonValue(pad, index) {
  const btn = pad.buttons?.[index];
  if (btn == null) return 0;
  if (typeof btn === 'object') return Number(btn.value) || 0;
  return btn ? 1 : 0;
}

/**
 * Read a trigger. Prefer standard buttons 6/7.
 * Only use axis fallback when the button slot is missing (not when value is 0).
 * Never map right-stick axes — that caused phantom throttle/brake.
 */
function readTrigger(pad, buttonIndex, axisIndex) {
  const buttons = pad.buttons || [];
  if (buttonIndex < buttons.length) {
    return Math.max(0, Math.min(1, buttonValue(pad, buttonIndex)));
  }
  const axis = pad.axes?.[axisIndex];
  if (typeof axis !== 'number' || !Number.isFinite(axis)) return 0;
  // Triggers-as-axes usually rest at -1 and travel to +1
  return Math.max(0, Math.min(1, (axis + 1) / 2));
}

function edgeButton(value, state) {
  const now = performance.now();
  if (value > 0.55) {
    if (!state.latched && now >= state.readyAt) {
      state.latched = true;
      state.readyAt = now + EDGE_COOLDOWN_MS;
      return true;
    }
    state.latched = true;
  } else if (value < 0.35) {
    state.latched = false;
  }
  return false;
}

/**
 * Combined keyboard + Xbox / generic gamepad sample for one frame.
 */
export function sampleInput() {
  const pad = getGamepad();

  let steer = 0;
  if (keyHeld('KeyA') || keyHeld('ArrowLeft') || keyCharHeld('a')) steer -= 1;
  if (keyHeld('KeyD') || keyHeld('ArrowRight') || keyCharHeld('d')) steer += 1;

  let throttle =
    keyHeld('KeyW') || keyHeld('ArrowUp') || keyCharHeld('w') || keyCharHeld('arrowup') ? 1 : 0;
  let brake =
    keyHeld('KeyS') || keyHeld('ArrowDown') || keyCharHeld('s') || keyCharHeld('arrowdown') ? 1 : 0;

  let confirm = consumePressed('Enter') || consumePressed('Space');
  let pause = consumePressed('Escape') || consumePressed('KeyP');
  let back = consumePressed('Backspace');

  if (pad) {
    steer += applyDeadzone(pad.axes[0] || 0);

    // Standard mapping: LT=6 RT=7. Axis fallback only if button missing.
    const rt = readTrigger(pad, 7, 5);
    const lt = readTrigger(pad, 6, 2);

    throttle = Math.max(throttle, rt);
    brake = Math.max(brake, lt);

    // Face buttons as digital fallback (A accel, B brake) when triggers unused
    if (rt < 0.05) throttle = Math.max(throttle, buttonValue(pad, 0) > 0.5 ? 1 : 0);
    if (lt < 0.05) brake = Math.max(brake, buttonValue(pad, 1) > 0.5 ? 1 : 0);

    if (edgeButton(buttonValue(pad, 0), edgeState.a)) confirm = true;
    if (edgeButton(buttonValue(pad, 9), edgeState.start)) pause = true;
    if (edgeButton(buttonValue(pad, 1), edgeState.b)) back = true;
  }

  return {
    steer: Math.max(-1, Math.min(1, steer)),
    throttle: Math.max(0, Math.min(1, throttle)),
    brake: Math.max(0, Math.min(1, brake)),
    confirm,
    pause,
    back,
    padConnected: Boolean(pad),
  };
}

export function endInputFrame() {
  endFrame();
}
