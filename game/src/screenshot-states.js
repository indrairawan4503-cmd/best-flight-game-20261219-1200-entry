// screenshot-states.js — deterministic poses for the entry screenshots.
//
// ?shot=cover|approach|mission|debrief drops the real game into a genuine
// mid-sortie state: same mission director, same flight model values, same
// renderer — just parked at a chosen instant with a fixed clock, so the
// same seed always renders the same frame. Nothing here is a mockup;
// every gauge, banner and marker is computed from the state below.

import { riverX, landmarks, RUNWAY, runwayThreshold } from './terrain-world.js';
import { startMission, finishSortie } from './mission-director.js';
import { newPlane } from './flight-model.js';

function headingToward(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

// Returns { screen, mission, plane, time, cameraMode } or null.
export function shotSetup(name) {
  if (name === 'cover') {
    // Mid-slalom, banked into the bend, ring three dead ahead over the river.
    const mission = startMission(0);
    mission.objectiveAt = 2;
    mission.objectives[0].done = true;
    mission.objectives[1].done = true;
    mission.ringStates = ['done', 'done', 'next', 'todo', 'todo', 'todo', 'todo', 'todo'];
    mission.score = 590;
    mission.time = 74;
    const ring = mission.objectives[2];
    const plane = newPlane({
      x: riverX(300) + 26, y: 86, z: 292, speed: 56, throttle: 0.72, fuel: 86,
    });
    plane.heading = headingToward(plane, ring);
    plane.bank = 0.34;
    plane.pitch = 0.045;
    plane.hull = 100;
    return { screen: 'flying', mission, plane, time: 74, cameraMode: 'chase' };
  }

  if (name === 'approach') {
    // Short final to the mesa strip: gates flown, gear down, PAPI in view.
    const mission = startMission(3);
    mission.objectiveAt = 2;
    mission.objectives[0].done = true;
    mission.objectives[1].done = true;
    mission.ringStates = ['done', 'done'];
    mission.score = 680;
    mission.time = 96;
    const t = runwayThreshold();
    const plane = newPlane({
      x: RUNWAY.centerX - 9, y: RUNWAY.elevation + 23, z: t.z - 252,
      heading: 0.012, speed: 34, throttle: 0.34, fuel: 64,
      gearDown: true, flaps: 2,
    });
    plane.bank = -0.05;
    plane.pitch = -0.055;
    plane.vspeed = -2.1;
    return { screen: 'flying', mission, plane, time: 96, cameraMode: 'chase' };
  }

  if (name === 'mission') {
    // The rescue swoop: low over the river, flare and smoke ahead.
    const mission = startMission(1);
    mission.score = 0;
    mission.time = 58;
    const rescue = landmarks().rescue;
    const plane = newPlane({
      x: rescue.x - 74, y: rescue.y + 27, z: rescue.z - 292,
      speed: 38, throttle: 0.46, fuel: 78, flaps: 1,
    });
    plane.heading = headingToward(plane, rescue) + 0.16;
    plane.bank = -0.20;
    plane.pitch = -0.02;
    plane.vspeed = -0.8;
    return { screen: 'flying', mission, plane, time: 58, cameraMode: 'chase' };
  }

  if (name === 'debrief') {
    // Parked on the strip after a clean slalom sortie, grade card up.
    const mission = startMission(0);
    mission.objectives.forEach((o) => { o.done = true; });
    mission.objectiveAt = mission.objectives.length;
    mission.ringStates = mission.ringStates.map(() => 'done');
    mission.score = 2140;
    mission.time = 312;
    mission.passenger = false;
    const plane = newPlane({
      x: RUNWAY.centerX + 3, y: RUNWAY.elevation + 2.1, z: RUNWAY.centerZ + 30,
      heading: 0.01, speed: 0, throttle: 0, fuel: 57,
      gearDown: true, flaps: 1, onGround: true,
    });
    plane.hull = 94;
    plane.touchdown = {
      sink: 0.9, speedKt: 58, offset: 3, along: 150,
      onStrip: true, gearDown: true, bank: 0.02,
    };
    finishSortie(mission, plane, 'complete');
    return { screen: 'debrief', mission, plane, time: 312, cameraMode: 'chase' };
  }

  return null;
}
