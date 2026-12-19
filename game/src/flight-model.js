// flight-model.js — how the courier plane flies, stalls, lands and breaks.
//
// An arcade model with honest trade-offs: throttle buys speed, speed buys
// climb and turn rate, bank steals lift, flaps lower the stall but add drag,
// and the ground always collects its debt. The renderer and instrument
// panel only read this state; every decision about motion lives here.

import { terrainHeight, runwayState, isWater } from './terrain-world.js';

export const LIMITS = {
  stallSpeed: 25,        // m/s, clean (~49 kt)
  flapStallRelief: 2.6,  // m/s per flap notch
  maxSpeed: 82,          // m/s structural comfort (~159 kt)
  cruiseSpeed: 54,
  maxBank: 1.05,         // radians
  maxPitch: 0.46,
  minPitch: -0.52,
  gearHeight: 2.1,       // metres of airframe above the wheels' contact
};

export function newPlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading ?? 0,
    pitch: start.pitch ?? 0,
    bank: start.bank ?? 0,
    speed: start.speed ?? 52,          // m/s
    vspeed: 0,                          // m/s, + climbing
    throttle: start.throttle ?? 0.66,
    fuel: start.fuel ?? 100,            // percent
    hull: 100,                          // percent
    gearDown: start.gearDown ?? false,
    flaps: start.flaps ?? 0,            // 0, 1, 2
    onGround: start.onGround ?? false,
    stalled: false,
    engineOut: false,
    buffet: 0,                          // 0..1 airframe shake for the camera
    propAngle: 0,
    distanceFlown: 0,
    airTime: 0,
    touchdown: null,                    // filled on the landing that ends a sortie
    crashed: null,                      // { reason } when the sortie ends badly
  };
}

export function stallSpeed(plane) {
  return LIMITS.stallSpeed - plane.flaps * LIMITS.flapStallRelief +
    Math.abs(plane.bank) * 4.5; // turning raises the stall, as it should
}

export function altitudeFt(plane) {
  return Math.max(0, Math.round(plane.y * 3.28084));
}

export function speedKt(plane) {
  return Math.round(plane.speed * 1.94384);
}

export function headingDeg(plane) {
  let deg = (plane.heading * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  return Math.round(deg) % 360;
}

export function aglMetres(plane) {
  return plane.y - terrainHeight(plane.x, plane.z);
}

// One physics step. `controls` is { pitch, bank, rudder, throttleDelta,
// brake } each roughly -1..1. `env` carries wind and elapsed time so gusts
// are the same for physics, particles and sound. Returns event strings the
// director may care about ('touchdown', 'crash', 'stall-start', ...).
export function stepFlight(plane, controls, env, dt) {
  const events = [];
  if (plane.crashed) return events;
  dt = Math.min(dt, 0.05);

  // --- engine & fuel -------------------------------------------------------
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0 && !plane.engineOut) {
    plane.engineOut = true;
    events.push('engine-out');
  }
  const thrust = plane.engineOut ? 0 : plane.throttle;
  if (!plane.engineOut) {
    // Full throttle drinks; idle sips. A sortie is a fuel budget.
    plane.fuel = Math.max(0, plane.fuel - dt * (0.16 + plane.throttle * 0.85));
  }
  plane.propAngle += dt * (6 + thrust * 46);

  // --- attitude ------------------------------------------------------------
  const authority = clamp(plane.speed / 46, 0.35, 1.15); // controls bite with speed
  if (!plane.onGround) {
    plane.pitch = clamp(
      plane.pitch + controls.pitch * dt * 0.85 * authority,
      LIMITS.minPitch, LIMITS.maxPitch);
    // Gentle pitch stability: let go and she settles toward level flight.
    plane.pitch += (0.015 - plane.pitch) * dt * 0.22;
    const targetBank = controls.bank * LIMITS.maxBank;
    plane.bank += (targetBank - plane.bank) * Math.min(1, dt * 3.4);
  } else {
    plane.bank += (0 - plane.bank) * Math.min(1, dt * 5);
    plane.pitch += (0 - plane.pitch) * Math.min(1, dt * 4);
    // Nose-wheel steering on the rollout, rudder pedals do the work.
    plane.heading += controls.rudder * dt * clamp(plane.speed / 22, 0, 1) * 0.5;
  }

  // --- speed: thrust against drag, gravity along the flight path ----------
  const drag = 0.0038 * plane.speed * plane.speed +
    plane.flaps * 1.15 + (plane.gearDown ? 0.85 : 0);
  let accel = thrust * 17.5 - drag - Math.sin(plane.pitch) * 9.81;
  if (plane.onGround) {
    accel -= 1.6 + (controls.brake ? 7.5 : 0); // rolling resistance + brakes
    if (plane.speed < 0.4 && thrust < 0.25) accel = Math.min(accel, 0);
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, 96);

  // --- stall & buffet ------------------------------------------------------
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < stallSpeed(plane);
  if (plane.stalled && !wasStalled) events.push('stall-start');
  if (plane.stalled) {
    plane.pitch = Math.max(LIMITS.minPitch, plane.pitch - dt * 0.55); // nose drops
    plane.bank += Math.sin(env.time * 7.3) * dt * 0.35;                // wing rock
  }
  const overspeed = clamp((plane.speed - LIMITS.maxSpeed) / 12, 0, 1);
  if (overspeed > 0 && !plane.onGround) {
    plane.hull = Math.max(0, plane.hull - overspeed * dt * 2.2); // airframe protest
  }
  plane.buffet = plane.stalled ? 0.85 : overspeed * 0.7 +
    clamp((30 - plane.speed) / 30, 0, 1) * 0.25;

  // --- turn: bank to turn, rudder skids a little ---------------------------
  if (!plane.onGround) {
    const turnRate = (Math.tan(clamp(plane.bank, -1.1, 1.1)) * 9.81) /
      Math.max(plane.speed, 18);
    plane.heading += (turnRate + controls.rudder * 0.14) * dt;
  }

  // --- vertical: flight-path climb minus sink ------------------------------
  const liftFactor = plane.stalled ? 0.35 : 1;
  let sink = (1 - liftFactor) * 7.5 +
    Math.abs(plane.bank) * 2.4 * clamp(46 / Math.max(plane.speed, 20), 0.6, 1.8) -
    plane.flaps * 0.55;
  // Ground effect: a cushion of air in the last metres softens arrivals.
  const agl = aglMetres(plane);
  if (agl < 9 && !plane.onGround) sink -= (9 - agl) * 0.16;
  plane.vspeed = Math.sin(plane.pitch) * plane.speed * liftFactor - sink +
    env.gustY;
  if (plane.onGround) plane.vspeed = 0;

  // --- integrate position ----------------------------------------------------
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  const rx = Math.cos(plane.heading);
  const rz = -Math.sin(plane.heading);
  const vx = fx * plane.speed + rx * env.windX;
  const vz = fz * plane.speed + rz * env.windX;
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += plane.vspeed * dt;
  plane.distanceFlown += plane.speed * dt;
  if (!plane.onGround) plane.airTime += dt;

  // Soft ceiling: the evening thermals give up around 900 m.
  if (plane.y > 920) {
    plane.y = 920;
    plane.vspeed = Math.min(plane.vspeed, 0);
  }

  // --- ground contact --------------------------------------------------------
  const groundY = terrainHeight(plane.x, plane.z);
  const floorY = groundY + LIMITS.gearHeight;
  if (plane.y <= floorY) {
    plane.y = floorY;
    if (!plane.onGround) {
      handleTouchdown(plane, groundY, events);
    }
    plane.onGround = true;
    // Rolling over rough ground at speed chews the gear and the hull.
    const strip = runwayState(plane.x, plane.z);
    if (!strip.inside && plane.speed > 14) {
      plane.hull = Math.max(0, plane.hull - dt * plane.speed * 0.55);
      plane.buffet = Math.max(plane.buffet, 0.6);
      if (plane.hull <= 0 && !plane.crashed) {
        plane.crashed = { reason: 'Gear torn off on rough ground' };
        events.push('crash');
      }
    }
    // Taking off again: enough speed and a pull lifts her off.
    if (plane.speed > stallSpeed(plane) + 6 && controls.pitch > 0.25 && !plane.crashed) {
      plane.onGround = false;
      plane.y = floorY + 0.6;
      plane.touchdown = null;
      events.push('liftoff');
    }
  } else if (plane.y > floorY + 1.2) {
    plane.onGround = false;
  }

  return events;
}

// The moment of truth. A good arrival is gear-down, on the strip, gentle
// sink, near the centreline, at a sane speed. Anything else costs hull —
// or the aeroplane.
function handleTouchdown(plane, groundY, events) {
  const strip = runwayState(plane.x, plane.z);
  const sink = -plane.vspeed;
  const record = {
    sink,
    speedKt: speedKt(plane),
    offset: strip.offset,
    along: strip.along,
    onStrip: strip.inside,
    gearDown: plane.gearDown,
    bank: plane.bank,
  };
  plane.touchdown = record;
  events.push('touchdown');

  const inWater = isWater(plane.x, plane.z);
  if (inWater && plane.speed > 16) {
    plane.crashed = { reason: 'Ditched in the Emberwash at speed' };
    plane.hull = 0;
    events.push('crash');
    return;
  }
  if (!plane.gearDown && plane.speed > 20) {
    plane.hull = Math.max(0, plane.hull - 46);
    events.push('belly-landing');
    if (sink > 5.5) {
      plane.crashed = { reason: 'Belly-flopped onto the mesa rock' };
      events.push('crash');
    }
    return;
  }
  if (sink > 7.5 || Math.abs(plane.bank) > 0.62) {
    plane.crashed = {
      reason: sink > 7.5 ? 'Arrived far too hard — gear collapsed' : 'Wingtip dug in on touchdown',
    };
    plane.hull = 0;
    events.push('crash');
    return;
  }
  // Firm arrivals bend things; gentle ones are free.
  const damage = Math.max(0, (sink - 2.6)) * 9 + (strip.inside ? 0 : 7);
  if (damage > 0) {
    plane.hull = Math.max(0, plane.hull - damage);
    events.push('hard-landing');
  }
  if (plane.hull <= 0) {
    plane.crashed = { reason: 'Airframe gave up on arrival' };
    events.push('crash');
  }
}

// Grade a completed landing for the debrief: sink rate, centreline and
// touchdown speed each contribute; S is a greaser on the numbers.
export function gradeLanding(record) {
  if (!record) return { grade: '—', points: 0, notes: ['No landing recorded'] };
  const notes = [];
  let points = 1000;
  const sinkPenalty = Math.round(Math.max(0, record.sink - 0.7) * 130);
  points -= sinkPenalty;
  notes.push(record.sink < 1.1 ? 'Feather touchdown' :
    record.sink < 2.4 ? 'Firm but fair arrival' : 'Heavy arrival — the gear felt that');
  const offsetPenalty = Math.round(Math.abs(record.offset) * 9);
  points -= offsetPenalty;
  notes.push(Math.abs(record.offset) < 4 ? 'On the centreline' :
    Math.abs(record.offset) < 12 ? 'A little wide of centre' : 'Near the strip edge');
  const speedPenalty = Math.round(Math.max(0, record.speedKt - 62) * 7);
  points -= speedPenalty;
  notes.push(record.speedKt <= 62 ? 'Touchdown speed spot on' : 'Came in hot');
  if (!record.onStrip) { points -= 420; notes.push('Off the strip entirely'); }
  if (!record.gearDown) { points -= 380; notes.push('Gear was still up'); }
  points = Math.max(0, points);
  const grade = points >= 880 ? 'S' : points >= 720 ? 'A' :
    points >= 540 ? 'B' : points >= 340 ? 'C' : 'D';
  return { grade, points, notes };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
