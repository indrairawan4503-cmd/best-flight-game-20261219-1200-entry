// terrain-world.js — the Emberwash Canyon itself.
//
// One analytic heightfield drives everything: the renderer shades it, the
// flight model collides with it, and the missions place their rings, camps
// and the mesa-top strip on it. Because it is a pure function of (x, z) the
// world is endless, identical on every run, and needs no stored map.
//
// Coordinates: metres. x east, z north, y up. Heading 0 faces north (+z),
// heading PI/2 faces east (+x). The river meanders north through a canyon
// whose walls step up in strata benches to a scrub plateau dotted with
// flat-topped mesas. The courier strip sits on its own tabletop east of
// the river's northern bend.

export const WORLD = {
  name: 'Emberwash Canyon',
  stripName: 'Tabletop Strip',
  riverName: 'Emberwash River',
};

// The runway: a gravel strip on a flattened mesa top, aligned north.
// thresholdZ is the southern (landing) end; you land heading north.
export const RUNWAY = {
  centerX: 780,
  centerZ: 2380,
  length: 560,
  width: 48,
  elevation: 172,
  heading: 0,
};

export function runwayThreshold() {
  return { x: RUNWAY.centerX, z: RUNWAY.centerZ - RUNWAY.length / 2, y: RUNWAY.elevation };
}

// Where the river's centreline runs at a given z. Two sine bends make an
// S-curve the slalom rings can follow.
export function riverX(z) {
  return 260 * Math.sin(z * 0.00105) + 140 * Math.sin(z * 0.0026 + 1.7);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0, edge1, v) {
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Flat-topped mesas scattered on the plateau: centre, radius, extra height.
// Their tops are level enough to read as tabletops against the dusk sky.
const MESAS = [
  { x: -1150, z: 300, r: 520, h: 74 },
  { x: 1250, z: 650, r: 460, h: 62 },
  { x: -980, z: 1650, r: 430, h: 88 },
  { x: 1420, z: 2050, r: 560, h: 70 },
  { x: -1350, z: 2750, r: 600, h: 96 },
  { x: 420, z: 3450, r: 520, h: 66 },
  { x: -620, z: -950, r: 480, h: 70 },
  { x: 1180, z: -700, r: 540, h: 82 },
  { x: -1700, z: 900, r: 700, h: 110 },
  { x: 1850, z: 1400, r: 720, h: 104 },
];

// Distant silhouette mesas for the horizon ring (drawn hazed, never landed on).
export const FAR_MESAS = [
  { x: -3200, z: 1800, r: 1500, h: 430 },
  { x: 3400, z: 2600, r: 1700, h: 470 },
  { x: -600, z: 4600, r: 1900, h: 500 },
  { x: 2600, z: -2400, r: 1600, h: 440 },
  { x: -3400, z: -1600, r: 1500, h: 410 },
  { x: 800, z: -4200, r: 1800, h: 480 },
];

// Height of the ground at (x, z), in metres above the river datum.
export function terrainHeight(x, z) {
  const dRiver = Math.abs(x - riverX(z));

  // Canyon cross-section: sandy floor, then benches stepping up to plateau.
  const wall = 152 * smoothstep(85, 430, dRiver);
  // Strata terracing on the walls: quantise part of the rise so the
  // renderer catches flat benches and steep risers in different colours.
  const terraced = Math.floor(wall / 19) * 19 + (wall % 19) * 0.35;
  let h = wall * 0.45 + terraced * 0.55;

  // Gentle plateau undulation and a slow rise toward the far rim.
  const plateau = smoothstep(320, 700, dRiver);
  h += plateau * (13 * Math.sin(x * 0.0038 + 1.2) * Math.sin(z * 0.0031) +
                  8 * Math.sin(x * 0.0016 - z * 0.0022));
  h += 68 * smoothstep(950, 2400, dRiver);

  // Rolling dunes on the canyon floor so the river banks are not billiard-flat.
  h += (1 - plateau) * 3.2 * Math.sin(x * 0.02) * Math.sin(z * 0.017 + 2.0);

  // Mesas: smoothstep in from the rim gives a cliff face and a flat top.
  for (const m of MESAS) {
    const dx = x - m.x;
    const dz = z - m.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < m.r * 1.25) {
      h += m.h * smoothstep(m.r, m.r * 0.52, dist);
    }
  }

  // The strip's own tabletop: raise a mesa, then iron it flat at strip
  // elevation inside a rounded rectangle so landings have honest ground.
  const rx = Math.abs(x - RUNWAY.centerX);
  const rz = Math.abs(z - RUNWAY.centerZ);
  const mesaDist = Math.sqrt(rx * rx + rz * rz);
  if (mesaDist < 780) {
    h += 34 * smoothstep(780, 380, mesaDist);
    const flatX = 1 - smoothstep(RUNWAY.width * 2.6, RUNWAY.width * 5.2, rx);
    const flatZ = 1 - smoothstep(RUNWAY.length * 0.62, RUNWAY.length * 0.92, rz);
    const flat = Math.min(flatX, flatZ);
    h = h * (1 - flat) + RUNWAY.elevation * flat;
  }

  // Carve the river channel itself a touch below the sandbar floor.
  if (dRiver < 48) {
    h = Math.min(h, -2.5 + dRiver * 0.09);
  }
  return h;
}

// Is (x, z) over water? Used for colour, splash damage and the clinic dock.
export function isWater(x, z) {
  return Math.abs(x - riverX(z)) < 42 && terrainHeight(x, z) < 4;
}

// Runway membership test for touchdown grading: inside the strip rectangle,
// how far off centreline, and how far along from the threshold.
export function runwayState(x, z) {
  const along = z - (RUNWAY.centerZ - RUNWAY.length / 2);
  const offset = x - RUNWAY.centerX;
  return {
    inside: Math.abs(offset) <= RUNWAY.width / 2 && along >= 0 && along <= RUNWAY.length,
    offset,
    along,
    elevation: RUNWAY.elevation,
  };
}

// Deterministic hash for scatter placement: same cell, same cactus, forever.
export function cellHash(ix, iz, salt = 0) {
  let n = (ix * 374761393 + iz * 668265263 + salt * 2246822519) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

// Landmarks the missions and renderer share. Heights are sampled from the
// heightfield so tents and towers sit on the ground they are drawn on.
export function landmarks() {
  const rescueZ = 1520;
  const rescue = { x: riverX(rescueZ) + 86, z: rescueZ, label: 'Hiker sandbar' };
  rescue.y = terrainHeight(rescue.x, rescue.z);

  const clinicZ = 260;
  const clinic = { x: riverX(clinicZ) - 118, z: clinicZ, label: 'River clinic' };
  clinic.y = terrainHeight(clinic.x, clinic.z);

  const depotZ = -520;
  const depot = { x: riverX(depotZ) + 130, z: depotZ, label: 'Courier depot' };
  depot.y = terrainHeight(depot.x, depot.z);

  return { rescue, clinic, depot };
}

// The slalom course: eight rings following the river bends north, alternating
// height and lateral offset so the pilot must bank, climb and descend —
// not just hold the stick still. Each ring faces south, toward the pilot.
export function slalomRings() {
  const plan = [
    { z: -140, off: 0, alt: 74 },
    { z: 210, off: -64, alt: 58 },
    { z: 560, off: 70, alt: 92 },
    { z: 900, off: -58, alt: 64 },
    { z: 1240, off: 62, alt: 104 },
    { z: 1580, off: -70, alt: 70 },
    { z: 1900, off: 44, alt: 118 },
    { z: 2180, off: 150, alt: 150 },
  ];
  return plan.map((p, i) => ({
    index: i,
    x: riverX(p.z) + p.off,
    z: p.z,
    y: p.alt,
    radius: 27,
    heading: 0,
  }));
}

// Approach gates for the precision-landing mission: two rings on the final
// approach line south of the threshold, shrinking toward the strip.
export function approachGates() {
  const t = runwayThreshold();
  return [
    { index: 0, x: t.x, z: t.z - 980, y: RUNWAY.elevation + 128, radius: 34, heading: 0 },
    { index: 1, x: t.x, z: t.z - 520, y: RUNWAY.elevation + 64, radius: 28, heading: 0 },
  ];
}
