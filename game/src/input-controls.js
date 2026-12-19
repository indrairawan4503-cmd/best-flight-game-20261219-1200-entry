// input-controls.js — keyboard and mouse, translated into pilot intent.
//
// Held keys become continuous controls (pitch, bank, rudder, throttle);
// taps become one-shot actions (gear, flaps, camera, drop...) queued for
// main.js to consume. The mouse steers like a stick when it moves away
// from the centre of the canvas, and the wheel works the throttle —
// keyboard alone is always enough, mouse alone nearly is.

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const clicks = [];
  const mouse = { x: 0.5, y: 0.5, active: false, wheel: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyG',
    'KeyB', 'KeyC', 'KeyP', 'KeyR', 'KeyM', 'Enter', 'Escape',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'ShiftLeft', 'ShiftRight',
    'ControlLeft', 'ControlRight',
  ]);

  window.addEventListener('keydown', (event) => {
    if (!GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    // One-shot actions fire on the press, not while held.
    const tap = {
      KeyF: 'flaps', KeyG: 'gear', KeyC: 'camera', KeyP: 'pause',
      KeyR: 'restart', KeyM: 'mute', Space: 'drop', Enter: 'confirm',
      Escape: 'menu', Digit1: 'mission-0', Digit2: 'mission-1',
      Digit3: 'mission-2', Digit4: 'mission-3',
    }[event.code];
    if (tap) actions.push(tap);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width;
    mouse.y = (event.clientY - rect.top) / rect.height;
    mouse.active = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.active = false; });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    clicks.push({
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    });
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    mouse.wheel += event.deltaY < 0 ? 1 : -1;
  }, { passive: false });

  // Continuous controls for this frame. Keyboard wins; the mouse stick
  // only speaks when no arrow/A/D key is held, so the two never fight.
  function readControls() {
    let pitch = 0;
    let bank = 0;
    let rudder = 0;
    let throttleDelta = 0;

    if (held.has('ArrowUp')) pitch -= 1;    // push: nose down
    if (held.has('ArrowDown')) pitch += 1;  // pull: nose up
    if (held.has('ArrowLeft') || held.has('KeyA')) bank -= 1;
    if (held.has('ArrowRight') || held.has('KeyD')) bank += 1;
    if (held.has('KeyQ')) rudder -= 1;
    if (held.has('KeyE')) rudder += 1;
    if (held.has('KeyW') || held.has('ShiftLeft') || held.has('ShiftRight')) throttleDelta += 1;
    if (held.has('KeyS') || held.has('ControlLeft') || held.has('ControlRight')) throttleDelta -= 1;

    if (mouse.active && pitch === 0 && bank === 0) {
      const dx = (mouse.x - 0.5) * 2;
      const dy = (mouse.y - 0.52) * 2;
      if (Math.abs(dx) > 0.14) bank = clampUnit((dx - Math.sign(dx) * 0.14) * 1.5);
      if (Math.abs(dy) > 0.14) pitch = clampUnit((dy - Math.sign(dy) * 0.14) * 1.4);
    }
    if (mouse.wheel !== 0) {
      throttleDelta += mouse.wheel * 2.4;
      mouse.wheel = 0;
    }

    return {
      pitch, bank, rudder, throttleDelta,
      brake: held.has('KeyB'),
    };
  }

  return {
    readControls,
    takeActions() {
      const out = actions.slice();
      actions.length = 0;
      return out;
    },
    takeClicks() {
      const out = clicks.slice();
      clicks.length = 0;
      return out;
    },
    mouse,
  };
}

function clampUnit(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

// The control card shown on the title screen and pause overlay. Kept here
// so the words always match the bindings above.
export const CONTROL_CARD = [
  ['W / S or wheel', 'Throttle'],
  ['Arrows / mouse', 'Pitch and bank (bank to turn)'],
  ['A / D', 'Bank left / right'],
  ['Q / E', 'Rudder'],
  ['F', 'Flaps (lower stall, more drag)'],
  ['G', 'Landing gear'],
  ['B', 'Wheel brake'],
  ['Space', 'Drop serum crate'],
  ['C', 'Camera: chase / cockpit'],
  ['P', 'Pause'],
  ['R', 'Restart sortie'],
  ['M', 'Mute'],
];
