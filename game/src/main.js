// main.js — boot, screens, the frame loop, and wiring between modules.
//
// Emberwash Courier: four dusk sorties over a red-rock canyon. This file
// owns the game state machine (title / flying / paused / debrief), the
// chase camera, wind, and the conversation between input, flight model,
// mission director, renderer, panel and sound. Each of those does one
// job; main.js is the conductor, not another instrument.

import { createInput } from './input-controls.js';
import { createAudio } from './audio-synth.js';
import { newPlane, stepFlight, clamp } from './flight-model.js';
import { startMission, stepMission, dropCrate, saveBest } from './mission-director.js';
import { drawWorld } from './renderer-3d.js';
import { drawPanel, drawHud } from './instrument-panel.js';
import { drawTitle, drawPause, drawDebrief, missionCardRects } from './hud-screens.js';
import { shotSetup } from './screenshot-states.js';
import { riverX } from './terrain-world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');

if (!ctx) {
  document.getElementById('fallback').hidden = false;
  canvas.hidden = true;
  throw new Error('canvas 2d unavailable');
}

const input = createInput(canvas);
const audio = createAudio();

const game = {
  screen: 'title',          // title | flying | paused | debrief
  mission: null,
  missionIndex: 0,
  plane: null,
  cameraMode: 'chase',      // chase | cockpit
  cam: { x: 0, y: 120, z: -700, heading: 0, pitch: -0.12, fovScale: 1 },
  time: 0,
  hoverIndex: -1,
  isNewBest: false,
  debriefAt: null,          // mission time when the debrief card appears
  frozen: false,            // screenshot states hold one instant
};

// --- sortie setup --------------------------------------------------------------
function beginSortie(index) {
  game.missionIndex = index;
  game.mission = startMission(index);
  game.plane = newPlane(game.mission.start);
  game.screen = 'flying';
  game.isNewBest = false;
  game.debriefAt = null;
  snapCamera();
}

function beginTitleDemo() {
  // The title flies itself: a lazy autopilot down the river bends so the
  // menu floats over the living canyon, rings and all.
  game.missionIndex = 0;
  game.mission = startMission(0);
  game.plane = newPlane({ x: riverX(-620), y: 102, z: -620, heading: 0.03, speed: 54, throttle: 0.68 });
  game.screen = 'title';
  snapCamera();
}

// --- camera ----------------------------------------------------------------------
function cameraTarget() {
  const p = game.plane;
  if (game.cameraMode === 'cockpit') {
    return {
      x: p.x + Math.sin(p.heading) * 2,
      y: p.y + 2.3,
      z: p.z + Math.cos(p.heading) * 2,
      heading: p.heading,
      pitch: p.pitch - 0.015,
    };
  }
  const back = 32;
  return {
    x: p.x - Math.sin(p.heading) * back,
    y: p.y + 10.5,
    z: p.z - Math.cos(p.heading) * back,
    heading: p.heading,
    pitch: -0.135 + p.pitch * 0.42,
  };
}

function snapCamera() {
  const t = cameraTarget();
  game.cam.x = t.x;
  game.cam.y = t.y;
  game.cam.z = t.z;
  game.cam.heading = t.heading;
  game.cam.pitch = t.pitch;
  game.cam.fovScale = 1;
}

function updateCamera(dt) {
  const t = cameraTarget();
  if (game.cameraMode === 'cockpit' || dt === 0) {
    snapCamera();
    game.cam.fovScale = 1 + clamp((game.plane.speed - 58) / 220, 0, 0.14);
    return;
  }
  // Lagged chase: position eases, heading trails a touch in turns so the
  // camera never fights the pilot, pitch follows the nose.
  const posK = 1 - Math.exp(-dt * 5.2);
  game.cam.x += (t.x - game.cam.x) * posK;
  game.cam.y += (t.y - game.cam.y) * (1 - Math.exp(-dt * 3.6));
  game.cam.z += (t.z - game.cam.z) * posK;
  let dh = t.heading - game.cam.heading;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  game.cam.heading += dh * (1 - Math.exp(-dt * 4.2));
  game.cam.pitch += (t.pitch - game.cam.pitch) * (1 - Math.exp(-dt * 5));
  game.cam.fovScale = 1 + clamp((game.plane.speed - 58) / 200, 0, 0.15);
}

// Evening air over hot rock: a crosswind that breathes, plus thermals.
function environment(time) {
  return {
    time,
    windX: Math.sin(time * 0.21) * 2.3 + Math.sin(time * 0.67 + 1.4) * 1.15,
    gustY: Math.sin(time * 1.63) * 0.34 + Math.sin(time * 4.1 + 0.7) * 0.13,
  };
}

// --- actions -----------------------------------------------------------------------
function handleActions(actions) {
  for (const action of actions) {
    if (action.startsWith('mission-')) {
      const index = Number(action.slice('mission-'.length));
      audio.ensure();
      audio.cue('click');
      beginSortie(index);
      continue;
    }
    switch (action) {
      case 'pause':
        if (game.screen === 'flying') game.screen = 'paused';
        else if (game.screen === 'paused') game.screen = 'flying';
        break;
      case 'menu':
        if (game.screen !== 'title') beginTitleDemo();
        break;
      case 'restart':
        if (game.screen === 'flying' || game.screen === 'paused' || game.screen === 'debrief') {
          beginSortie(game.missionIndex);
        }
        break;
      case 'confirm':
        if (game.screen === 'title') { audio.ensure(); beginSortie(0); }
        break;
      case 'mute':
        audio.toggleMute();
        break;
      case 'camera':
        if (game.screen === 'flying') {
          game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
          snapCamera();
        }
        break;
      case 'gear':
        if (game.screen === 'flying' && !game.plane.onGround) {
          game.plane.gearDown = !game.plane.gearDown;
          audio.cue('gear');
        }
        break;
      case 'flaps':
        if (game.screen === 'flying') {
          game.plane.flaps = (game.plane.flaps + 1) % 3;
          audio.cue('flap');
        }
        break;
      case 'drop':
        if (game.screen === 'flying' && dropCrate(game.mission, game.plane)) {
          audio.cue('drop');
        }
        break;
      default:
        break;
    }
  }
}

function handleClicks(clicks) {
  for (const click of clicks) {
    audio.ensure();
    if (game.screen === 'title') {
      const rects = missionCardRects();
      const index = rects.findIndex((r) =>
        click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h);
      if (index >= 0) {
        audio.cue('click');
        beginSortie(index);
      }
    }
  }
}

// --- simulation ----------------------------------------------------------------------
function stepTitleDemo(dt) {
  const p = game.plane;
  // Steer for a point on the river ahead; hold a gentle cruise height.
  const targetX = riverX(p.z + 340);
  const desired = Math.atan2(targetX - p.x, 340);
  let dh = desired - p.heading;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  const controls = {
    pitch: clamp((104 - p.y) * 0.02, -0.4, 0.4),
    bank: clamp(dh * 1.7, -0.75, 0.75),
    rudder: 0,
    throttleDelta: clamp((0.68 - p.throttle) * 3, -1, 1),
    brake: false,
  };
  stepFlight(p, controls, environment(game.time), dt);
  p.fuel = 100; // the demo never runs dry
  if (p.z > 2350) beginTitleDemo();
}

function stepSortie(dt) {
  const controls = input.readControls();
  const env = environment(game.time);
  // Two half-steps keep ground contact honest at low frame rates.
  let events = [];
  for (let i = 0; i < 2; i++) {
    events = events.concat(stepFlight(game.plane, controls, env, dt / 2));
  }
  const cues = stepMission(game.mission, game.plane, events, env, dt);
  for (const cue of cues) audio.cue(cue);
  for (const e of events) {
    if (e === 'touchdown' && !game.plane.crashed) audio.cue('thump');
  }

  if (game.mission.finished && game.debriefAt === null) {
    game.isNewBest = saveBest(game.missionIndex, game.mission.debrief.total);
    game.debriefAt = game.time + (game.mission.outcome === 'complete' ? 0.9 : 1.8);
  }
  if (game.debriefAt !== null && game.time >= game.debriefAt) {
    game.screen = 'debrief';
  }
}

// --- frame -----------------------------------------------------------------------------
let lastStamp = null;

function frame(stamp) {
  requestAnimationFrame(frame);
  if (lastStamp === null) lastStamp = stamp;
  let dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  if (game.frozen) dt = 0;
  if (game.screen !== 'paused') game.time += dt;

  handleActions(input.takeActions());
  handleClicks(input.takeClicks());

  // Title hover follows the mouse over the mission cards.
  if (game.screen === 'title' && input.mouse.active) {
    const mx = input.mouse.x * canvas.width;
    const my = input.mouse.y * canvas.height;
    game.hoverIndex = missionCardRects().findIndex((r) =>
      mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
  } else {
    game.hoverIndex = -1;
  }

  if (dt > 0) {
    if (game.screen === 'title') stepTitleDemo(dt);
    else if (game.screen === 'flying') stepSortie(dt);
    else if (game.screen === 'debrief' && game.plane.speed > 0) {
      // Let a wreck settle; a parked plane simply sits in the dusk.
      stepFlight(game.plane,
        { pitch: 0, bank: 0, rudder: 0, throttleDelta: -1, brake: true },
        environment(game.time), dt);
    }
    updateCamera(dt);
  }

  const scene = {
    plane: game.plane,
    mission: game.mission,
    cam: game.cam,
    time: game.time,
    cameraMode: game.cameraMode,
    screen: game.screen,
  };
  const proj = drawWorld(ctx, scene);
  if (game.screen === 'title') {
    drawTitle(ctx, game.time, game.hoverIndex);
  } else {
    drawHud(ctx, scene, proj);
    if (game.screen === 'paused') drawPause(ctx);
    if (game.screen === 'debrief') drawDebrief(ctx, game.mission, game.plane, game.isNewBest);
  }
  drawPanel(ctx, game.plane, game.time);
  audio.update(game.plane, game.screen === 'flying');
}

// --- boot --------------------------------------------------------------------------------
const shotName = new URLSearchParams(window.location.search).get('shot');
const shot = shotName ? shotSetup(shotName) : null;
if (shot) {
  game.screen = shot.screen;
  game.mission = shot.mission;
  game.missionIndex = shot.mission.index;
  game.plane = shot.plane;
  game.time = shot.time;
  game.cameraMode = shot.cameraMode;
  game.frozen = true;
  snapCamera();
} else {
  beginTitleDemo();
}
requestAnimationFrame(frame);
