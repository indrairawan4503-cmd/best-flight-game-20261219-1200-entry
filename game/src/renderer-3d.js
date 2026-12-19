// renderer-3d.js — a software 3D painter for Emberwash Canyon.
//
// Canvas2D only, no library: the heightfield from terrain-world.js is
// projected as a shaded polygon grid (painter's order, strata colours,
// distance haze), then rings, the mesa strip, camps, cacti and the crate
// are drawn far-to-near on top. The aircraft and instrument panel have
// their own files; this one owns the world the pilot looks at.

import {
  terrainHeight, riverX, cellHash, landmarks, RUNWAY, FAR_MESAS,
} from './terrain-world.js';
import { drawAircraft, drawCockpitNose } from './aircraft-renderer.js';

const VIEW_W = 1280;
const VIEW_H = 800;

// --- camera projection -------------------------------------------------------
// Camera space: right, up, depth. World points are yawed by the camera
// heading, then pitched; screen position is a plain perspective divide.
export function makeProjector(cam) {
  const f = 648 * (cam.fovScale ?? 1);
  const cx = VIEW_W / 2;
  const cy = 336;
  const sinH = Math.sin(cam.heading);
  const cosH = Math.cos(cam.heading);
  const sinP = Math.sin(cam.pitch);
  const cosP = Math.cos(cam.pitch);

  function camSpace(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const fwd = dx * sinH + dz * cosH;
    const right = dx * cosH - dz * sinH;
    const depth = fwd * cosP + dy * sinP;
    const vert = dy * cosP - fwd * sinP;
    return [right, vert, depth];
  }
  function screenOf(cs) {
    return {
      x: cx + (f * cs[0]) / cs[2],
      y: cy - (f * cs[1]) / cs[2],
      depth: cs[2],
      scale: f / cs[2],
    };
  }
  function point(x, y, z) {
    const cs = camSpace(x, y, z);
    if (cs[2] < 2.5) return null;
    return screenOf(cs);
  }
  // Filled polygon from world points, clipped against the near plane so
  // ground sweeping under the camera never tears a hole in the frame.
  function poly(ctx, pts, fill, stroke = null, lineWidth = 1) {
    let clipped = pts.map((p) => camSpace(p[0], p[1], p[2]));
    clipped = clipNear(clipped, 3);
    if (clipped.length < 3) return false;
    ctx.beginPath();
    clipped.forEach((cs, i) => {
      const s = screenOf(cs);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
    return true;
  }
  function line(ctx, a, b, stroke, lineWidth = 1) {
    let seg = clipNear([camSpace(a[0], a[1], a[2]), camSpace(b[0], b[1], b[2])], 3, true);
    if (seg.length < 2) return;
    const sa = screenOf(seg[0]);
    const sb = screenOf(seg[1]);
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  return { camSpace, screenOf, point, poly, line, f, cx, cy };
}

function clipNear(pts, near, isSegment = false) {
  const out = [];
  const n = pts.length;
  const edges = isSegment ? 1 : n;
  for (let i = 0; i < edges; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const aIn = a[2] >= near;
    const bIn = b[2] >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        near,
      ]);
    }
  }
  return out;
}

// --- colour helpers ----------------------------------------------------------
function rgb(c) {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}
function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function shade(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}
const HAZE = [196, 116, 96];

const STRATA = [
  [198, 132, 76],   // canyon sand
  [186, 108, 58],
  [166, 82, 47],
  [146, 66, 42],
  [128, 58, 40],
  [112, 62, 44],    // plateau scrub-rock
  [96, 54, 42],
];

function terrainColour(h, gradMag, dRiver, ix, iz) {
  if (dRiver < 42 && h < 5) {
    // River water: teal catching the last light, brighter mid-channel.
    const sparkle = cellHash(ix, iz, 7) * 26;
    return [34 + sparkle, 128 + sparkle, 130 + sparkle * 0.6];
  }
  if (dRiver < 64 && h < 10) {
    // Pale wet sand along the banks softens the water's edge.
    return [216, 168, 108];
  }
  let idx = h < 14 ? 0 : h < 42 ? 1 : h < 78 ? 2 : h < 116 ? 3 : h < 148 ? 4 : h < 205 ? 5 : 6;
  let base = STRATA[idx];
  if (gradMag > 0.38) {
    // Canyon walls show their strata bands, bench by bench.
    const band = Math.floor(h / 19) % 2 === 0 ? [132, 56, 40] : [172, 92, 56];
    base = mix(base, band, gradMag > 0.85 ? 0.85 : 0.45);
  } else if (idx >= 5) {
    // Plateau: patchy olive scrub over the rock.
    const scrub = cellHash(ix, iz, 11);
    if (scrub > 0.55) base = mix(base, [111, 90, 53], 0.45);
  } else if (idx === 0 && cellHash(ix, iz, 13) > 0.6) {
    base = mix(base, [224, 170, 108], 0.5); // pale sandbars
  }
  return base;
}

// --- sky ---------------------------------------------------------------------
function drawSky(ctx, cam, proj, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, 340);
  grad.addColorStop(0, '#241536');
  grad.addColorStop(0.34, '#4b2350');
  grad.addColorStop(0.58, '#8a3a56');
  grad.addColorStop(0.78, '#c95f4a');
  grad.addColorStop(1, '#eda15c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Early stars in the indigo overhead, fixed to the sky not the screen:
  // they slide slowly against the heading so turns feel real.
  ctx.fillStyle = 'rgba(255,240,220,0.85)';
  for (let i = 0; i < 90; i++) {
    const az = cellHash(i, 31) * Math.PI * 2;
    let rel = az - cam.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    if (Math.abs(rel) > 1.15) continue;
    const elev = 0.32 + cellHash(i, 37) * 0.85;
    const sx = proj.cx + Math.tan(rel) * proj.f;
    const sy = proj.cy - Math.tan(elev - cam.pitch) * proj.f;
    if (sy < 4 || sy > 300) continue;
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 1.7 + i * 2.3));
    ctx.globalAlpha = tw * Math.max(0, 1 - sy / 320);
    const r = cellHash(i, 41) > 0.85 ? 1.9 : 1.1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The sun, low in the west-northwest, with a layered glow.
  const sunAz = -0.66;
  let rel = sunAz - cam.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(rel) < 1.35) {
    const sx = proj.cx + Math.tan(rel) * proj.f;
    const sy = proj.cy - Math.tan(0.055 - cam.pitch) * proj.f;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 330);
    glow.addColorStop(0, 'rgba(255,214,150,0.95)');
    glow.addColorStop(0.18, 'rgba(255,166,96,0.55)');
    glow.addColorStop(0.55, 'rgba(240,110,80,0.20)');
    glow.addColorStop(1, 'rgba(240,110,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 340, sy - 340, 680, 680);
    ctx.fillStyle = '#ffe3ae';
    ctx.beginPath();
    ctx.arc(sx, sy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(sx, sy, 21, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFarMesas(ctx, proj) {
  const sorted = FAR_MESAS
    .map((m) => ({ m, p: proj.point(m.x, m.h, m.z) }))
    .filter((e) => e.p && e.p.depth < 9000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { m } of sorted) {
    const top = [];
    const base = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const wobble = 1 + (cellHash(i, m.r) - 0.5) * 0.24;
      top.push([m.x + Math.cos(a) * m.r * wobble, m.h, m.z + Math.sin(a) * m.r * 0.72 * wobble]);
      base.push([m.x + Math.cos(a) * m.r * 1.22 * wobble, 30, m.z + Math.sin(a) * m.r * 0.9 * wobble]);
    }
    for (let i = 0; i < 12; i++) {
      const j = (i + 1) % 12;
      proj.poly(ctx, [base[i], base[j], top[j], top[i]], 'rgba(122,66,74,0.88)');
    }
    proj.poly(ctx, top, 'rgba(146,82,82,0.9)');
  }
}

// Puffy dusk clouds: dark bellies, lit pink tops, drifting slowly east.
const CLOUDS = [];
for (let i = 0; i < 42; i++) {
  CLOUDS.push({
    x: -3400 + cellHash(i, 51) * 6800,
    z: -2400 + cellHash(i, 53) * 7600,
    y: 320 + cellHash(i, 57) * 170,
    r: 130 + cellHash(i, 59) * 230,
    seed: i,
  });
}

function drawClouds(ctx, proj, time) {
  const drift = (time * 2.2) % 6800;
  const visible = [];
  for (const c of CLOUDS) {
    let x = c.x + drift;
    if (x > 3400) x -= 6800;
    const p = proj.point(x, c.y, c.z);
    if (p && p.depth > 260 && p.depth < 5200 && p.x > -420 && p.x < VIEW_W + 420) {
      visible.push({ c, p });
    }
  }
  visible.sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of visible) {
    const w = c.r * p.scale;
    const h = w * 0.30;
    const puffs = 5;
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1) - 0.5;
      const px = p.x + t * w * 1.15;
      const py = p.y + Math.abs(t) * h * 0.55 + (cellHash(c.seed, i) - 0.5) * h * 0.3;
      const pr = w * (0.34 - Math.abs(t) * 0.17);
      ctx.fillStyle = 'rgba(84,44,74,0.72)';
      ctx.beginPath();
      ctx.ellipse(px, py + pr * 0.22, pr, pr * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(238,150,130,0.66)';
      ctx.beginPath();
      ctx.ellipse(px, py - pr * 0.10, pr * 0.92, pr * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- terrain grid --------------------------------------------------------------
const GRID_STEP = 44;
const GRID_N = 62;

function drawTerrain(ctx, cam, proj) {
  const x0 = Math.round(cam.x / GRID_STEP) * GRID_STEP - (GRID_N / 2) * GRID_STEP;
  const z0 = Math.round(cam.z / GRID_STEP) * GRID_STEP - (GRID_N / 2) * GRID_STEP;
  const verts = new Array((GRID_N + 1) * (GRID_N + 1));
  for (let iz = 0; iz <= GRID_N; iz++) {
    for (let ix = 0; ix <= GRID_N; ix++) {
      const x = x0 + ix * GRID_STEP;
      const z = z0 + iz * GRID_STEP;
      const h = terrainHeight(x, z);
      verts[iz * (GRID_N + 1) + ix] = { x, z, h, cs: proj.camSpace(x, h, z) };
    }
  }

  const cells = [];
  for (let iz = 0; iz < GRID_N; iz++) {
    for (let ix = 0; ix < GRID_N; ix++) {
      const a = verts[iz * (GRID_N + 1) + ix];
      const b = verts[iz * (GRID_N + 1) + ix + 1];
      const c = verts[(iz + 1) * (GRID_N + 1) + ix + 1];
      const d = verts[(iz + 1) * (GRID_N + 1) + ix];
      const depth = (a.cs[2] + b.cs[2] + c.cs[2] + d.cs[2]) / 4;
      if (depth < -GRID_STEP) continue;
      cells.push({ ix, iz, a, b, c, d, depth });
    }
  }
  cells.sort((p, q) => q.depth - p.depth);

  // Sun direction (west, low): west-facing walls catch the last light,
  // east-facing walls fall into violet shadow. This one dot product is
  // most of what makes the canyon read as depth.
  const light = [-0.72, 0.52, 0.30];

  for (const cell of cells) {
    const { a, b, c, d } = cell;
    const hAvg = (a.h + b.h + c.h + d.h) / 4;
    const cx = (a.x + c.x) / 2;
    const cz = (a.z + c.z) / 2;
    const dhdx = (b.h + c.h - a.h - d.h) / (2 * GRID_STEP);
    const dhdz = (d.h + c.h - a.h - b.h) / (2 * GRID_STEP);
    const gradMag = Math.hypot(dhdx, dhdz);
    const inv = 1 / Math.hypot(dhdx, 1, dhdz);
    const nDotL = (-dhdx * light[0] + light[1] - dhdz * light[2]) * inv;
    const grain = 0.93 + cellHash(cell.ix + Math.round(x0 / GRID_STEP), cell.iz + Math.round(z0 / GRID_STEP), 17) * 0.14;
    const lit = (0.44 + 0.86 * Math.max(0, nDotL)) * grain;

    let colour = terrainColour(hAvg, gradMag, Math.abs(cx - riverX(cz)), cell.ix + Math.round(x0 / GRID_STEP), cell.iz + Math.round(z0 / GRID_STEP));
    colour = shade(colour, lit);
    const hazeT = Math.min(0.84, 1 - Math.exp(-Math.max(cell.depth, 0) / 1450));
    colour = mix(colour, HAZE, hazeT);

    let clipped = clipNear([a.cs, b.cs, c.cs, d.cs], 3);
    if (clipped.length < 3) continue;
    ctx.beginPath();
    clipped.forEach((cs, i) => {
      const s = proj.screenOf(cs);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    const fill = rgb(colour);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = fill; // same-colour stroke seals hairline gaps
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// Sun glints dancing on the river surface near the camera.
function drawRiverGlints(ctx, cam, proj, time) {
  const zStart = Math.floor((cam.z - 700) / 55) * 55;
  for (let i = 0; i < 30; i++) {
    const z = zStart + i * 55;
    const jitter = (cellHash(Math.round(z / 55), 71) - 0.5) * 56;
    const x = riverX(z) + jitter;
    const p = proj.point(x, 0.5, z);
    if (!p || p.depth > 1500) continue;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 2.4 + z * 0.05));
    ctx.fillStyle = `rgba(255,205,150,${0.5 * twinkle})`;
    const w = Math.max(2, 16 * p.scale * 0.14);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- built things --------------------------------------------------------------
function drawBox(ctx, proj, cx, baseY, cz, w, d, h, wall, roof) {
  const x1 = cx - w / 2, x2 = cx + w / 2;
  const z1 = cz - d / 2, z2 = cz + d / 2;
  const y1 = baseY, y2 = baseY + h;
  const faces = [
    { pts: [[x1, y1, z1], [x2, y1, z1], [x2, y2, z1], [x1, y2, z1]], c: shade(wall, 0.82) },
    { pts: [[x2, y1, z1], [x2, y1, z2], [x2, y2, z2], [x2, y2, z1]], c: shade(wall, 0.62) },
    { pts: [[x2, y1, z2], [x1, y1, z2], [x1, y2, z2], [x2, y2, z2]], c: shade(wall, 1.0) },
    { pts: [[x1, y1, z2], [x1, y1, z1], [x1, y2, z1], [x1, y2, z2]], c: shade(wall, 1.12) },
  ];
  faces.sort((p, q) => depthOf(proj, q.pts) - depthOf(proj, p.pts));
  for (const f of faces) proj.poly(ctx, f.pts, rgb(f.c));
  proj.poly(ctx, [[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]], rgb(roof));
}

function depthOf(proj, pts) {
  let sum = 0;
  for (const p of pts) sum += proj.camSpace(p[0], p[1], p[2])[2];
  return sum / pts.length;
}

function drawTent(ctx, proj, cx, baseY, cz, w, d, h, colour) {
  const x1 = cx - w / 2, x2 = cx + w / 2;
  const z1 = cz - d / 2, z2 = cz + d / 2;
  const ridgeY = baseY + h;
  proj.poly(ctx, [[x1, baseY, z1], [cx, ridgeY, z1], [cx, ridgeY, z2], [x1, baseY, z2]], rgb(shade(colour, 1.1)));
  proj.poly(ctx, [[x2, baseY, z2], [cx, ridgeY, z2], [cx, ridgeY, z1], [x2, baseY, z1]], rgb(shade(colour, 0.66)));
  proj.poly(ctx, [[x1, baseY, z2], [x2, baseY, z2], [cx, ridgeY, z2]], rgb(shade(colour, 0.9)));
  proj.poly(ctx, [[x2, baseY, z1], [x1, baseY, z1], [cx, ridgeY, z1]], rgb(shade(colour, 0.78)));
}

function drawRunway(ctx, proj, plane, time) {
  const { centerX, centerZ, length, width, elevation } = RUNWAY;
  const x1 = centerX - width / 2, x2 = centerX + width / 2;
  const z1 = centerZ - length / 2, z2 = centerZ + length / 2;
  const y = elevation + 0.25;

  // Gravel apron, then the strip itself.
  proj.poly(ctx, [
    [x1 - 26, y - 0.15, z1 - 30], [x2 + 26, y - 0.15, z1 - 30],
    [x2 + 26, y - 0.15, z2 + 30], [x1 - 26, y - 0.15, z2 + 30],
  ], '#8a5f42');
  proj.poly(ctx, [[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]], '#4c3b38');

  // Edge lines.
  proj.line(ctx, [x1 + 1.2, y + 0.1, z1], [x1 + 1.2, y + 0.1, z2], 'rgba(255,240,214,0.85)', 2);
  proj.line(ctx, [x2 - 1.2, y + 0.1, z1], [x2 - 1.2, y + 0.1, z2], 'rgba(255,240,214,0.85)', 2);

  // Threshold piano keys.
  for (let i = 0; i < 6; i++) {
    const bx = x1 + 4 + i * ((width - 8) / 6);
    proj.poly(ctx, [
      [bx, y + 0.12, z1 + 6], [bx + 3.4, y + 0.12, z1 + 6],
      [bx + 3.4, y + 0.12, z1 + 34], [bx, y + 0.12, z1 + 34],
    ], 'rgba(255,244,220,0.92)');
  }
  // Centreline dashes and touchdown-zone marks.
  for (let z = z1 + 60; z < z2 - 30; z += 46) {
    proj.poly(ctx, [
      [centerX - 0.9, y + 0.12, z], [centerX + 0.9, y + 0.12, z],
      [centerX + 0.9, y + 0.12, z + 22], [centerX - 0.9, y + 0.12, z + 22],
    ], 'rgba(255,244,220,0.8)');
  }
  for (const side of [-1, 1]) {
    proj.poly(ctx, [
      [centerX + side * 9 - 1.6, y + 0.12, z1 + 92], [centerX + side * 9 + 1.6, y + 0.12, z1 + 92],
      [centerX + side * 9 + 1.6, y + 0.12, z1 + 122], [centerX + side * 9 - 1.6, y + 0.12, z1 + 122],
    ], 'rgba(255,220,150,0.9)');
  }

  // Edge lights, amber, brighter as the light fails.
  for (let z = z1; z <= z2; z += 56) {
    for (const lx of [x1 - 2.5, x2 + 2.5]) {
      const p = proj.point(lx, y + 1.1, z);
      if (!p || p.depth > 1150) continue;
      const r = Math.min(6.5, Math.max(1.6, 2.6 * p.scale * 0.55));
      ctx.fillStyle = 'rgba(255,178,84,0.28)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffcf8a';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Approach light row south of the threshold.
  for (let i = 1; i <= 5; i++) {
    const p = proj.point(centerX, y + 0.8, z1 - i * 42);
    if (!p || p.depth > 1700) continue;
    ctx.fillStyle = i % 2 ? '#fff2cf' : '#ffd9a0';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.min(6, Math.max(1.8, 2.4 * p.scale * 0.5)), 0, Math.PI * 2);
    ctx.fill();
  }

  // PAPI: four boxes left of the touchdown zone; white = high, red = low.
  const glide = Math.atan2(plane.y - elevation, Math.max(1, z1 + 110 - plane.z));
  const whites = glide > 0.085 ? 4 : glide > 0.062 ? 3 : glide > 0.045 ? 2 : glide > 0.028 ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const px = x1 - 12 - i * 5.5;
    drawBox(ctx, proj, px, y, z1 + 110, 3.6, 1.6, 1.5, [40, 36, 40], [30, 28, 32]);
    const p = proj.point(px, y + 1.1, z1 + 109);
    if (p) {
      ctx.fillStyle = i < whites ? '#fff6e0' : '#ff4a3a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, 3 * p.scale * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Strip buildings: hangar, tower cab, fuel shed, windsock.
  const gy = elevation;
  drawBox(ctx, proj, x2 + 58, gy, centerZ + 60, 46, 34, 13, [150, 96, 66], [96, 58, 48]);
  drawBox(ctx, proj, x2 + 58, gy + 13, centerZ + 60, 48, 20, 4, [120, 74, 54], [80, 48, 42]);
  drawBox(ctx, proj, x2 + 44, gy, centerZ - 70, 14, 14, 17, [168, 118, 82], [70, 52, 50]);
  drawBox(ctx, proj, x2 + 44, gy + 17, centerZ - 70, 17, 17, 6, [52, 74, 84], [40, 40, 48]);
  drawBox(ctx, proj, x1 - 40, gy, centerZ + 150, 22, 16, 8, [140, 104, 72], [92, 60, 46]);
  for (let i = 0; i < 5; i++) {
    drawBox(ctx, proj, x1 - 34 + i * 4.4, gy, centerZ + 128, 3.4, 3.4, 4.6,
      i % 2 ? [176, 84, 52] : [70, 110, 116], [50, 44, 44]);
  }
  // Tower beacon, winking green-white.
  const beacon = proj.point(x2 + 44, gy + 25, centerZ - 70);
  if (beacon && Math.sin(time * 2.6) > 0.2) {
    ctx.fillStyle = '#b8ffd2';
    ctx.beginPath();
    ctx.arc(beacon.x, beacon.y, Math.max(2.2, 3.4 * beacon.scale * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  // Windsock: pole and an orange cone streaming with the gusts.
  const sockX = x1 - 20, sockZ = z1 + 60;
  proj.line(ctx, [sockX, gy, sockZ], [sockX, gy + 9, sockZ], '#e8ddca', 2);
  const flap = Math.sin(time * 5.1) * 0.8;
  proj.poly(ctx, [
    [sockX, gy + 9, sockZ], [sockX + 7.5, gy + 8.2 + flap * 0.3, sockZ + 1.5],
    [sockX + 7.5, gy + 7.2 + flap * 0.3, sockZ + 1.5], [sockX, gy + 7.6, sockZ],
  ], '#ff7a3c');
}

function drawCamps(ctx, proj, mission, time) {
  const marks = landmarks();

  // River clinic: white tents, a red-cross roof sign, crates and a dock.
  const c = marks.clinic;
  drawTent(ctx, proj, c.x, c.y, c.z, 22, 16, 7, [238, 232, 218]);
  drawTent(ctx, proj, c.x - 20, c.y, c.z + 14, 15, 12, 5.5, [226, 216, 196]);
  drawBox(ctx, proj, c.x + 16, c.y, c.z - 8, 12, 10, 6, [150, 104, 70], [100, 64, 48]);
  // Red cross on the main tent roof, readable from the air.
  const crossY = c.y + 7.4;
  proj.poly(ctx, [[c.x - 1.6, crossY, c.z - 5], [c.x + 1.6, crossY, c.z - 5],
    [c.x + 1.6, crossY, c.z + 5], [c.x - 1.6, crossY, c.z + 5]], '#d83a30');
  proj.poly(ctx, [[c.x - 5, crossY, c.z - 1.6], [c.x + 5, crossY, c.z - 1.6],
    [c.x + 5, crossY, c.z + 1.6], [c.x - 5, crossY, c.z + 1.6]], '#d83a30');
  // Drop target: painted rings on the sand beside the clinic.
  for (const [r, colour] of [[30, 'rgba(255,240,210,0.75)'], [19, 'rgba(216,58,48,0.8)'], [9, 'rgba(255,240,210,0.9)']]) {
    const pts = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const px = c.x + Math.cos(a) * r;
      const pz = c.z + Math.sin(a) * r;
      pts.push([px, terrainHeight(px, pz) + 0.5, pz]);
    }
    proj.poly(ctx, pts, colour);
  }

  // Rescue sandbar: tent, crates, and the hiker waving beside a flare.
  const r = marks.rescue;
  const rescued = mission && mission.passenger;
  drawTent(ctx, proj, r.x + 12, r.y, r.z - 6, 13, 11, 5, [214, 120, 60]);
  drawBox(ctx, proj, r.x + 4, r.y, r.z + 8, 5, 5, 4, [150, 104, 70], [100, 64, 48]);
  drawBox(ctx, proj, r.x + 10, r.y, r.z + 10, 4, 4, 3, [120, 140, 110], [80, 90, 70]);
  if (!rescued) {
    // Flare: bright core, glow, and a smoke column leaning with the wind.
    const flare = proj.point(r.x, r.y + 1.2, r.z);
    if (flare) {
      const flicker = 0.8 + 0.3 * Math.sin(time * 23);
      const glow = ctx.createRadialGradient(flare.x, flare.y, 1, flare.x, flare.y, 46 * flare.scale * 0.3 + 14);
      glow.addColorStop(0, `rgba(255,120,60,${0.85 * flicker})`);
      glow.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(flare.x, flare.y, 46 * flare.scale * 0.3 + 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd9a8';
      ctx.beginPath();
      ctx.arc(flare.x, flare.y, Math.max(2.4, 3.4 * flare.scale * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const t = ((time * 0.14 + i / 9) % 1);
      const sx = r.x + t * 26 + Math.sin(time * 1.3 + i) * 2;
      const sy = r.y + 3 + t * 46;
      const p = proj.point(sx, sy, r.z);
      if (!p) continue;
      ctx.fillStyle = `rgba(238,150,110,${0.34 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (3 + t * 11) * p.scale * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    // The hiker: tiny, bright jacket, arm waving — worth finding.
    const hp = proj.point(r.x - 5, r.y, r.z + 3);
    if (hp && hp.depth < 900) {
      const s = hp.scale;
      ctx.strokeStyle = '#ffe14a';
      ctx.lineWidth = Math.max(1.6, 1.5 * s * 0.4);
      ctx.beginPath();
      ctx.moveTo(hp.x, hp.y);
      ctx.lineTo(hp.x, hp.y - 5.2 * s * 0.4);
      const wave = Math.sin(time * 6) * 1.6 * s * 0.4;
      ctx.moveTo(hp.x, hp.y - 4.4 * s * 0.4);
      ctx.lineTo(hp.x + 2.4 * s * 0.4 + wave, hp.y - 6.4 * s * 0.4);
      ctx.moveTo(hp.x, hp.y - 4.4 * s * 0.4);
      ctx.lineTo(hp.x - 2.2 * s * 0.4, hp.y - 2.6 * s * 0.4);
      ctx.stroke();
      ctx.fillStyle = '#f2c49b';
      ctx.beginPath();
      ctx.arc(hp.x, hp.y - 6 * s * 0.4, Math.max(1.4, 1.1 * s * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Courier depot at the canyon's south mouth.
  const d = marks.depot;
  drawBox(ctx, proj, d.x, d.y, d.z, 26, 18, 9, [156, 100, 68], [98, 60, 48]);
  drawTent(ctx, proj, d.x - 22, d.y, d.z + 10, 13, 11, 5, [206, 150, 96]);
}

// Scatter: saguaros on the plateau, cottonwoods by the river, rocks and
// scrub everywhere the hash says so. Billboard-simple, depth-sorted.
function drawScatter(ctx, cam, proj) {
  const cell = 115;
  const range = 9;
  const cix = Math.round(cam.x / cell);
  const ciz = Math.round(cam.z / cell);
  const items = [];
  for (let iz = ciz - range; iz <= ciz + range; iz++) {
    for (let ix = cix - range; ix <= cix + range; ix++) {
      const roll = cellHash(ix, iz, 23);
      if (roll > 0.62) continue;
      const x = ix * cell + cellHash(ix, iz, 29) * cell;
      const z = iz * cell + cellHash(ix, iz, 31) * cell;
      const h = terrainHeight(x, z);
      const dRiver = Math.abs(x - riverX(z));
      if (dRiver < 46) continue; // nothing grows mid-river
      const p = proj.point(x, h, z);
      if (!p || p.depth < 24 || p.depth > 1250) continue;
      if (p.x < -90 || p.x > VIEW_W + 90 || p.y > 660) continue;
      let kind = 'rock';
      if (dRiver < 150 && h < 46) kind = roll < 0.34 ? 'tree' : 'scrub';
      else if (h > 120) kind = roll < 0.30 ? 'cactus' : roll < 0.46 ? 'scrub' : 'rock';
      else kind = roll < 0.22 ? 'cactus' : 'rock';
      items.push({ kind, x, z, h, p, seed: roll });
    }
  }
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const item of items) {
    const { p } = item;
    const s = p.scale;
    if (item.kind === 'cactus') {
      const hgt = (7 + item.seed * 6) * s * 0.42;
      ctx.strokeStyle = '#3f6b46';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.6, 1.7 * s * 0.42);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - hgt);
      ctx.moveTo(p.x, p.y - hgt * 0.55);
      ctx.lineTo(p.x - hgt * 0.30, p.y - hgt * 0.55);
      ctx.lineTo(p.x - hgt * 0.30, p.y - hgt * 0.82);
      ctx.moveTo(p.x, p.y - hgt * 0.68);
      ctx.lineTo(p.x + hgt * 0.28, p.y - hgt * 0.68);
      ctx.lineTo(p.x + hgt * 0.28, p.y - hgt * 0.94);
      ctx.stroke();
    } else if (item.kind === 'tree') {
      const hgt = (11 + item.seed * 7) * s * 0.42;
      ctx.strokeStyle = '#5a3d2c';
      ctx.lineWidth = Math.max(1.4, 1.1 * s * 0.42);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - hgt * 0.55);
      ctx.stroke();
      ctx.fillStyle = 'rgba(66,104,58,0.94)';
      for (const [ox, oy, rr] of [[0, -0.78, 0.34], [-0.24, -0.62, 0.26], [0.24, -0.64, 0.27]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * hgt, p.y + oy * hgt, rr * hgt, rr * hgt * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(150,170,90,0.5)';
      ctx.beginPath();
      ctx.ellipse(p.x - hgt * 0.1, p.y - hgt * 0.86, hgt * 0.2, hgt * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'scrub') {
      const w = (5 + item.seed * 5) * s * 0.42;
      ctx.fillStyle = 'rgba(96,96,58,0.9)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - w * 0.22, w * 0.55, w * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const w = (4 + item.seed * 7) * s * 0.42;
      ctx.fillStyle = item.seed > 0.4 ? '#7d5240' : '#8d5c44';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.55, p.y);
      ctx.lineTo(p.x - w * 0.2, p.y - w * 0.52);
      ctx.lineTo(p.x + w * 0.28, p.y - w * 0.66);
      ctx.lineTo(p.x + w * 0.58, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,140,0.35)';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.2, p.y - w * 0.52);
      ctx.lineTo(p.x + w * 0.28, p.y - w * 0.66);
      ctx.lineTo(p.x + w * 0.1, p.y - w * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.lineCap = 'butt';
}

// Rings: the slalom gates. The next one burns amber with a light pillar;
// done ones cool to green; the rest wait pale against the canyon.
function drawRings(ctx, proj, mission, time) {
  if (!mission) return;
  let ringNo = 0;
  const drawables = [];
  for (const obj of mission.objectives) {
    if (obj.type !== 'ring') continue;
    const state = mission.ringStates[ringNo++] ?? 'todo';
    const p = proj.point(obj.x, obj.y, obj.z);
    if (p) drawables.push({ obj, state, p });
  }
  drawables.sort((a, b) => b.p.depth - a.p.depth);
  for (const { obj, state, p } of drawables) {
    if (p.depth > (state === 'todo' ? 1500 : 2600)) continue;
    const ring = obj.ring;
    const right = [Math.cos(ring.heading), 0, -Math.sin(ring.heading)];
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      pts.push([
        obj.x + right[0] * Math.cos(a) * obj.radius,
        obj.y + Math.sin(a) * obj.radius,
        obj.z + right[2] * Math.cos(a) * obj.radius,
      ]);
    }
    const screen = pts.map((pt) => proj.point(pt[0], pt[1], pt[2]));
    if (screen.some((s) => !s)) continue;

    if (state === 'next') {
      // Light pillar from the canyon floor so the gate is findable.
      const groundY = terrainHeight(obj.x, obj.z);
      const top = proj.point(obj.x, obj.y + obj.radius, obj.z);
      const bottom = proj.point(obj.x, groundY, obj.z);
      if (top && bottom) {
        const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
        grad.addColorStop(0, 'rgba(255,190,90,0.30)');
        grad.addColorStop(1, 'rgba(255,190,90,0.02)');
        ctx.fillStyle = grad;
        const w = Math.max(3, 7 * p.scale * 0.4);
        ctx.fillRect(p.x - w / 2, top.y, w, bottom.y - top.y);
      }
    }

    const pulse = state === 'next' ? 1 + Math.sin(time * 4.2) * 0.10 : 1;
    const colours = {
      next: ['rgba(255,176,66,0.95)', '#ffe9bb'],
      done: ['rgba(96,220,150,0.55)', 'rgba(200,255,220,0.5)'],
      todo: ['rgba(255,190,140,0.17)', 'rgba(255,225,200,0.12)'],
    }[state];
    for (const [colour, widthScale] of [[colours[0], 1], [colours[1], 0.42]]) {
      ctx.beginPath();
      screen.forEach((s, i) => {
        const sx = p.x + (s.x - p.x) * pulse;
        const sy = p.y + (s.y - p.y) * pulse;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(1.6, 11 * p.scale * 0.4 * widthScale);
      ctx.stroke();
    }
    // Pennant flags on the rim, snapping in the evening wind.
    if (p.depth < 900) {
      for (const a of [Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
        const fx = obj.x + right[0] * Math.cos(a) * obj.radius;
        const fy = obj.y + Math.sin(a) * obj.radius;
        const fz = obj.z + right[2] * Math.cos(a) * obj.radius;
        const fp = proj.point(fx, fy, fz);
        if (!fp) continue;
        const fl = 9 * fp.scale * 0.4;
        const wave = Math.sin(time * 7 + a * 3) * fl * 0.18;
        ctx.fillStyle = state === 'next' ? '#ff5a3c' : 'rgba(255,150,110,0.75)';
        ctx.beginPath();
        ctx.moveTo(fp.x, fp.y);
        ctx.lineTo(fp.x + fl, fp.y + fl * 0.22 + wave);
        ctx.lineTo(fp.x, fp.y + fl * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

// The serum crate under its parachute, and where it came to rest.
function drawCrate(ctx, proj, mission) {
  const c = mission && mission.crate;
  if (!c) return;
  const p = proj.point(c.x, c.y, c.z);
  if (!p) return;
  const s = p.scale * 0.42;
  if (!c.landed) {
    // Canopy arc and shroud lines.
    ctx.strokeStyle = 'rgba(255,244,220,0.9)';
    ctx.lineWidth = Math.max(1.2, 1.1 * s);
    ctx.beginPath();
    ctx.arc(p.x, p.y - 9 * s, 8.5 * s, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,120,70,0.92)';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 9 * s, 8.5 * s, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - 8 * s, p.y - 9.6 * s);
    ctx.lineTo(p.x - 1.8 * s, p.y - 2 * s);
    ctx.moveTo(p.x + 8 * s, p.y - 9.6 * s);
    ctx.lineTo(p.x + 1.8 * s, p.y - 2 * s);
    ctx.stroke();
  }
  drawBox(ctx, proj, c.x, c.y - 1, c.z, 3.6, 3.6, 3.2, [196, 140, 84], [150, 100, 60]);
  // Red cross on the crate lid.
  const top = proj.point(c.x, c.y + 2.4, c.z);
  if (top) {
    ctx.fillStyle = '#d83a30';
    const u = Math.max(1.6, 1.5 * s);
    ctx.fillRect(top.x - u * 0.35, top.y - u, u * 0.7, u * 2);
    ctx.fillRect(top.x - u, top.y - u * 0.35, u * 2, u * 0.7);
  }
}

// Objective beacon for pickup/drop targets (rings have their own pillar).
function drawObjectiveBeacon(ctx, proj, mission, time) {
  if (!mission || mission.finished) return;
  const obj = mission.objectives[mission.objectiveAt];
  if (!obj || obj.type === 'ring') return;
  const top = proj.point(obj.x, obj.y + 95, obj.z);
  const bottom = proj.point(obj.x, obj.y, obj.z);
  if (!top || !bottom || bottom.depth > 3200) return;
  const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
  grad.addColorStop(0, 'rgba(120,240,220,0)');
  grad.addColorStop(1, `rgba(120,240,220,${0.20 + Math.sin(time * 3.4) * 0.06})`);
  ctx.fillStyle = grad;
  const w = Math.max(3, 8 * bottom.scale * 0.4);
  ctx.fillRect(bottom.x - w / 2, top.y, w, bottom.y - top.y);
}

// A few swifts working the canyon thermals, for life.
function drawBirds(ctx, proj, plane, time) {
  for (let i = 0; i < 7; i++) {
    const a = time * 0.11 + i * 0.9;
    const bx = plane.x + Math.cos(a) * (180 + i * 36);
    const bz = plane.z + Math.sin(a) * (180 + i * 36) + 120;
    const by = plane.y + 26 + Math.sin(time * 0.7 + i * 2) * 9;
    const p = proj.point(bx, by, bz);
    if (!p || p.depth > 900) continue;
    const flap = Math.sin(time * 9 + i * 1.7) * 3.2 * p.scale * 0.4;
    const w = 6.5 * p.scale * 0.4;
    ctx.strokeStyle = 'rgba(40,24,36,0.8)';
    ctx.lineWidth = Math.max(1.2, 1.2 * p.scale * 0.4);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + flap);
    ctx.quadraticCurveTo(p.x, p.y - 1.6 * p.scale * 0.4, p.x + w, p.y + flap);
    ctx.stroke();
  }
}

// Speed streaks at the frame edges when she is really moving.
function drawSpeedLines(ctx, plane, time) {
  const k = Math.max(0, (plane.speed - 58) / 30);
  if (k <= 0) return;
  ctx.strokeStyle = `rgba(255,236,210,${0.20 * Math.min(1, k)})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? 0 : VIEW_W;
    const y = ((cellHash(i, 83) * 620 + time * 900) % 620) + 30;
    const len = 40 + cellHash(i, 89) * 90 * k;
    ctx.beginPath();
    ctx.moveTo(side, y);
    ctx.lineTo(side + (side === 0 ? len : -len), y + (y - 336) * 0.06);
    ctx.stroke();
  }
}

// --- the whole frame -----------------------------------------------------------
export function drawWorld(ctx, scene) {
  const { plane, mission, cam, time, cameraMode } = scene;
  const proj = makeProjector(cam);

  drawSky(ctx, cam, proj, time);
  drawFarMesas(ctx, proj);
  drawClouds(ctx, proj, time);
  drawTerrain(ctx, cam, proj);
  drawRiverGlints(ctx, cam, proj, time);
  drawObjectiveBeacon(ctx, proj, mission, time);
  drawRunway(ctx, proj, plane, time);
  drawCamps(ctx, proj, mission, time);
  drawScatter(ctx, cam, proj);
  drawRings(ctx, proj, mission, time);
  drawCrate(ctx, proj, mission);
  drawBirds(ctx, proj, plane, time);

  // Aircraft shadow on the ground below: the pilot's height cue.
  const groundY = terrainHeight(plane.x, plane.z);
  const shadow = proj.point(plane.x, groundY + 0.6, plane.z);
  if (shadow && shadow.depth < 400) {
    const agl = plane.y - groundY;
    const alpha = Math.max(0.06, 0.42 - agl * 0.0028);
    const w = Math.max(8, 15 * shadow.scale * 0.42);
    ctx.fillStyle = `rgba(30,16,20,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, w, w * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (cameraMode === 'cockpit') drawCockpitNose(ctx, plane, time);
  else drawAircraft(ctx, plane, time);

  drawSpeedLines(ctx, plane, time);

  // Gentle vignette to seat the frame.
  const vig = ctx.createRadialGradient(640, 380, 420, 640, 400, 920);
  vig.addColorStop(0, 'rgba(20,8,18,0)');
  vig.addColorStop(1, 'rgba(20,8,18,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  return proj;
}
