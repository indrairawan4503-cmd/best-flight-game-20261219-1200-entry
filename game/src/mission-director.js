// mission-director.js — the four dusk sorties and how they are scored.
//
// Each mission is a chain of objectives over the same canyon: thread rings,
// swoop a rescue pickup, parachute a serum crate, and always come home to
// the mesa-top strip. The director watches the plane, advances objectives,
// keeps score and time, and writes the debrief. It never draws and never
// touches the controls — main.js feeds it the plane each frame.

import {
  riverX, terrainHeight, landmarks, slalomRings, approachGates, RUNWAY,
} from './terrain-world.js';
import { gradeLanding, aglMetres } from './flight-model.js';

export const MISSIONS = [
  {
    id: 'slalom',
    title: 'Canyon Ring Slalom',
    brief: 'Thread 8 rings down the river bends, then land on Tabletop Strip.',
    reward: '250 pts a ring · clean-run bonus',
  },
  {
    id: 'rescue',
    title: 'Sandbar Rescue',
    brief: 'Swoop low and slow over the flare to lift the hiker, then bring her home.',
    reward: 'Pickup bonus for a gentle pass',
  },
  {
    id: 'serum',
    title: 'Serum Drop',
    brief: 'Parachute the serum crate onto the clinic target, then land before dark.',
    reward: 'Accuracy pays — bullseye 900 pts',
  },
  {
    id: 'precision',
    title: 'Mesa Precision Landing',
    brief: 'Two approach gates, one short strip, no second chances at dusk.',
    reward: 'Graded S–D on sink, centreline, speed',
  },
];

function ringObjective(ring, label) {
  return {
    type: 'ring', label, x: ring.x, y: ring.y, z: ring.z,
    radius: ring.radius, done: false, ring,
  };
}

function landObjective(label = 'Land on Tabletop Strip') {
  return {
    type: 'land', label,
    x: RUNWAY.centerX, y: RUNWAY.elevation, z: RUNWAY.centerZ,
    radius: 60, done: false,
  };
}

// Build the starting state for a mission: where the plane begins, its fuel,
// and the objective chain. Starts are airborne and pointed at the first job
// so a sortie begins with flying, not with a takeoff tutorial.
export function startMission(index) {
  const marks = landmarks();
  const base = {
    index,
    score: 0,
    time: 0,
    objectiveAt: 0,
    objectives: [],
    crate: null,          // falling serum crate, when dropped
    crateDropped: false,
    passenger: false,
    finished: false,
    outcome: null,        // 'complete' | 'crashed' | 'ditched'
    messages: [],         // { text, at } toast queue for the HUD
    ringStates: [],       // per-ring 'next' | 'done' | 'todo' for the renderer
    start: null,
    debrief: null,
  };

  if (index === 0) {
    const rings = slalomRings();
    base.objectives = rings.map((r, i) =>
      ringObjective(r, `Ring ${i + 1} of ${rings.length} — follow the river`));
    base.objectives.push(landObjective('Climb east and land on Tabletop Strip'));
    base.ringStates = rings.map(() => 'todo');
    base.start = {
      x: riverX(-620), y: 96, z: -620, heading: 0.04, speed: 54,
      throttle: 0.68, fuel: 100,
    };
  } else if (index === 1) {
    const r = marks.rescue;
    base.objectives = [
      {
        type: 'pickup',
        label: 'Swoop the flare — low, slow, straight over the sandbar',
        x: r.x, y: r.y, z: r.z, radius: 78, done: false,
      },
      landObjective('Hiker aboard — land gently on Tabletop Strip'),
    ];
    base.start = {
      x: riverX(620), y: 128, z: 620, heading: 0.02, speed: 52,
      throttle: 0.64, fuel: 92,
    };
  } else if (index === 2) {
    const c = marks.clinic;
    base.objectives = [
      {
        type: 'drop',
        label: 'Drop the serum crate (Space) on the clinic target',
        x: c.x, y: c.y, z: c.z, radius: 46, done: false,
      },
      landObjective('Crate away — climb out and land on Tabletop Strip'),
    ];
    base.start = {
      x: riverX(-560), y: 150, z: -560, heading: 0.03, speed: 50,
      throttle: 0.62, fuel: 96,
    };
  } else {
    const gates = approachGates();
    base.objectives = gates.map((g, i) =>
      ringObjective(g, i === 0 ? 'Gate 1 — settle on the approach' :
        'Gate 2 — gear down, flaps, hold the glide'));
    base.objectives.push(landObjective('Land on Tabletop Strip — make it a greaser'));
    base.ringStates = gates.map(() => 'todo');
    base.start = {
      x: RUNWAY.centerX - 60, y: RUNWAY.elevation + 196, z: RUNWAY.centerZ - 1750,
      heading: 0.03, speed: 46, throttle: 0.42, fuel: 78,
      gearDown: true, flaps: 1,
    };
  }
  refreshRingStates(base);
  return base;
}

function refreshRingStates(mission) {
  let ringNo = 0;
  mission.objectives.forEach((obj, i) => {
    if (obj.type !== 'ring') return;
    mission.ringStates[ringNo] =
      obj.done ? 'done' : i === mission.objectiveAt ? 'next' : 'todo';
    ringNo++;
  });
}

export function currentObjective(mission) {
  return mission.objectives[mission.objectiveAt] ?? null;
}

function toast(mission, text) {
  mission.messages.push({ text, at: mission.time });
  if (mission.messages.length > 4) mission.messages.shift();
}

function advance(mission, points, text) {
  const obj = currentObjective(mission);
  if (obj) obj.done = true;
  mission.score += points;
  mission.objectiveAt++;
  if (text) toast(mission, text);
  refreshRingStates(mission);
}

// Drop the serum crate: it leaves with the plane's velocity, then the
// parachute takes over. Wind drift is part of the skill.
export function dropCrate(mission, plane) {
  if (mission.crateDropped || mission.finished) return false;
  const obj = currentObjective(mission);
  if (!obj || obj.type !== 'drop') return false;
  mission.crateDropped = true;
  mission.crate = {
    x: plane.x, y: plane.y - 2, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: Math.cos(plane.heading) * plane.speed * 0.82,
    vy: -1,
    landed: false, score: 0, missBy: 0,
  };
  toast(mission, 'Crate away — watch the chute');
  return true;
}

// Per-frame mission logic. `events` are flight-model events from this step;
// `env` carries wind for the crate. Returns sound cues for main.js.
export function stepMission(mission, plane, events, env, dt) {
  const cues = [];
  if (mission.finished) return cues;
  mission.time += dt;

  for (const e of events) {
    if (e === 'crash') {
      finishSortie(mission, plane, 'crashed');
      cues.push('crash');
      return cues;
    }
    if (e === 'hard-landing') { toast(mission, 'Hard arrival — hull damage'); cues.push('thump'); }
    if (e === 'belly-landing') { toast(mission, 'Belly landing! Gear was up'); cues.push('thump'); }
    if (e === 'engine-out') { toast(mission, 'Engine out — glide for the strip'); cues.push('warning'); }
    if (e === 'stall-start') cues.push('warning');
  }

  // Crate physics: parachute terminal velocity, wind drift, ground stop.
  if (mission.crate && !mission.crate.landed) {
    const c = mission.crate;
    c.vy = Math.max(c.vy - 9.81 * dt, -6.2);
    c.vx += (env.windX * 1.6 - c.vx) * dt * 0.55;
    c.vz += (0 - c.vz) * dt * 0.35;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
    const ground = terrainHeight(c.x, c.z);
    if (c.y <= ground + 1) {
      c.y = ground + 1;
      c.landed = true;
      const obj = currentObjective(mission);
      if (obj && obj.type === 'drop') {
        c.missBy = Math.hypot(c.x - obj.x, c.z - obj.z);
        c.score = c.missBy < 14 ? 900 : c.missBy < 30 ? 620 :
          c.missBy < 55 ? 380 : c.missBy < 95 ? 160 : 40;
        advance(mission, c.score,
          c.missBy < 14 ? 'Bullseye! Serum on the clinic roof' :
          `Crate down ${Math.round(c.missBy)} m from the target (+${c.score})`);
        cues.push('chime');
      }
    }
  }

  const obj = currentObjective(mission);
  if (!obj) return cues;

  if (obj.type === 'ring') {
    const dist = Math.hypot(plane.x - obj.x, plane.y - obj.y, plane.z - obj.z);
    if (dist < obj.radius * 0.92 && !plane.onGround) {
      // Centre bonus: threading the middle pays more than clipping the rim.
      const centred = dist < obj.radius * 0.42;
      advance(mission, centred ? 340 : 250,
        centred ? 'Dead centre through the ring (+340)' : 'Ring threaded (+250)');
      cues.push('chime');
    }
  } else if (obj.type === 'pickup') {
    const dist = Math.hypot(plane.x - obj.x, plane.z - obj.z);
    const agl = aglMetres(plane);
    if (dist < obj.radius && agl < 40 && plane.speed < 47 && !plane.onGround) {
      mission.passenger = true;
      const gentle = agl > 12 && plane.speed < 40;
      advance(mission, gentle ? 800 : 560,
        gentle ? 'Hiker scooped up clean (+800)' : 'Hiker aboard — rough scoop (+560)');
      cues.push('chime');
    }
  } else if (obj.type === 'land') {
    // Sortie ends when she is stopped (or nearly) on the ground after a
    // touchdown. Rolling slowly on the strip counts; so does stopping in
    // the scrub, at a price.
    if (plane.onGround && plane.touchdown && plane.speed < 3.2) {
      finishSortie(mission, plane, 'complete');
      cues.push('fanfare');
    }
  }
  return cues;
}

// Close the books: landing grade, fuel and hull bonuses, time, verdict.
export function finishSortie(mission, plane, outcome) {
  if (mission.finished) return;
  mission.finished = true;
  mission.outcome = outcome;
  const landing = gradeLanding(plane.touchdown);
  const lines = [];
  let total = mission.score;

  if (outcome === 'complete') {
    total += landing.points;
    lines.push(`Landing grade ${landing.grade} (+${landing.points})`);
    for (const note of landing.notes) lines.push(note);
    const fuelBonus = Math.round(plane.fuel * 3);
    const hullBonus = Math.round(plane.hull * 2.5);
    total += fuelBonus + hullBonus;
    lines.push(`Fuel remaining ${Math.round(plane.fuel)}% (+${fuelBonus})`);
    lines.push(`Hull integrity ${Math.round(plane.hull)}% (+${hullBonus})`);
    if (mission.passenger) lines.push('Hiker delivered safe and grinning');
    const doneCount = mission.objectives.filter((o) => o.done).length;
    if (doneCount === mission.objectives.length - 1) {
      total += 300;
      lines.push('Every objective flown (+300)');
    }
  } else {
    lines.push(plane.crashed ? plane.crashed.reason : 'Sortie lost');
    lines.push('The canyon keeps the wreck; the courier walks home');
  }

  mission.debrief = {
    outcome,
    grade: outcome === 'complete' ? landing.grade : '—',
    total,
    lines,
    time: mission.time,
    title: MISSIONS[mission.index].title,
  };
  mission.score = total;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Best score per mission, kept locally when the browser allows it.
export function loadBest(index) {
  try {
    const raw = window.localStorage.getItem(`emberwash-best-${index}`);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export function saveBest(index, score) {
  try {
    if (score > loadBest(index)) {
      window.localStorage.setItem(`emberwash-best-${index}`, String(score));
      return true;
    }
  } catch { /* private mode: scores simply do not persist */ }
  return false;
}
