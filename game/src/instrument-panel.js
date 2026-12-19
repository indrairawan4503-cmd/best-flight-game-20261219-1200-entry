// instrument-panel.js — the lit panel and the heads-up readouts.
//
// Bottom of the frame: artificial horizon, airspeed, altimeter, vertical
// speed, heading gyro, RPM and fuel dials, a compass strip, and warning
// lamps — all live from the flight model, all backlit amber for dusk.
// Top of the frame: ALT / HDG / SPD in big numerals, the mission banner,
// score, fuel and hull bars, and a marker on the current objective.

import { altitudeFt, speedKt, headingDeg, aglMetres, stallSpeed } from './flight-model.js';
import { currentObjective, formatTime } from './mission-director.js';

export const PANEL_TOP = 632;
const AMBER = '#ffb45e';
const CREAM = '#ffe9c8';
const DIM = '#c9a87e';

function dialFace(ctx, x, y, r, label) {
  // Bezel and glass.
  const bezel = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r * 1.12);
  bezel.addColorStop(0, '#5a4636');
  bezel.addColorStop(0.8, '#33261e');
  bezel.addColorStop(1, '#1d140f');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(x, y - r * 0.25, r * 0.15, x, y, r);
  face.addColorStop(0, '#2e2a33');
  face.addColorStop(1, '#17151d');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (label) {
    ctx.fillStyle = DIM;
    ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + r + 17);
  }
}

function needle(ctx, x, y, r, angle, colour = '#ffd9a0', width = 3.4) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-r * 0.16, width * 0.62);
  ctx.lineTo(r * 0.84, 0);
  ctx.lineTo(-r * 0.16, -width * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#e8ddca';
  ctx.beginPath();
  ctx.arc(x, y, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a382a';
  ctx.beginPath();
  ctx.arc(x, y, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

// Sweep helper: value in [min,max] to needle angle, 240 degrees of travel.
function sweepAngle(value, min, max) {
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return Math.PI * 0.75 + t * Math.PI * 1.5;
}

function ticks(ctx, x, y, r, min, max, majorEvery, minorEvery, numbers, colour = CREAM) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let v = min; v <= max + 0.001; v += minorEvery) {
    const a = sweepAngle(v, min, max);
    const major = Math.abs(v / majorEvery - Math.round(v / majorEvery)) < 0.001;
    const r1 = r * (major ? 0.80 : 0.88);
    ctx.strokeStyle = colour;
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    ctx.lineTo(x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96);
    ctx.stroke();
    if (major && numbers) {
      ctx.fillStyle = colour;
      ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
      ctx.fillText(numbers(v), x + Math.cos(a) * r * 0.64, y + Math.sin(a) * r * 0.64);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

function arcBand(ctx, x, y, r, min, max, from, to, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.93, sweepAngle(from, min, max), sweepAngle(to, min, max));
  ctx.stroke();
}

function drawHorizon(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.97, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.bank);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.translate(0, pitchPx);
  const sky = ctx.createLinearGradient(0, -r * 1.6, 0, 0);
  sky.addColorStop(0, '#7fb6c9');
  sky.addColorStop(1, '#c9e2e2');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 1.7);
  const gnd = ctx.createLinearGradient(0, 0, 0, r * 1.6);
  gnd.addColorStop(0, '#a5683e');
  gnd.addColorStop(1, '#6e3f26');
  ctx.fillStyle = gnd;
  ctx.fillRect(-r * 1.7, 0, r * 3.4, r * 1.7);
  ctx.fillStyle = '#fff3d8';
  ctx.fillRect(-r * 1.7, -1.4, r * 3.4, 2.8);
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(255,243,216,0.85)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = -deg * r * 0.026;
    const w = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-w, ly);
    ctx.lineTo(-r * 0.12, ly);
    ctx.moveTo(r * 0.12, ly);
    ctx.lineTo(w, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = '#ffb45e';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.58, y);
  ctx.lineTo(x - r * 0.18, y);
  ctx.lineTo(x - r * 0.18, y + r * 0.14);
  ctx.moveTo(x + r * 0.58, y);
  ctx.lineTo(x + r * 0.18, y);
  ctx.lineTo(x + r * 0.18, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffb45e';
  ctx.beginPath();
  ctx.arc(x, y, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  const ba = -Math.PI / 2 - plane.bank;
  ctx.moveTo(x + Math.cos(ba) * r * 0.97, y + Math.sin(ba) * r * 0.97);
  ctx.lineTo(x + Math.cos(ba + 0.09) * r * 0.82, y + Math.sin(ba + 0.09) * r * 0.82);
  ctx.lineTo(x + Math.cos(ba - 0.09) * r * 0.82, y + Math.sin(ba - 0.09) * r * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = 'butt';
}

function drawAirspeed(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'AIRSPEED KT');
  arcBand(ctx, x, y, r, 0, 180, 52, 122, '#57c46a');
  arcBand(ctx, x, y, r, 0, 180, 122, 150, '#e8c84a');
  arcBand(ctx, x, y, r, 0, 180, 150, 180, '#e04a3a');
  ticks(ctx, x, y, r, 0, 180, 20, 10, (v) => String(v));
  // Stall tick moves with flaps and bank.
  const stallKt = stallSpeed(plane) * 1.94384;
  const a = sweepAngle(stallKt, 0, 180);
  ctx.strokeStyle = '#ff5a4a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(a) * r * 0.74, y + Math.sin(a) * r * 0.74);
  ctx.lineTo(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98);
  ctx.stroke();
  needle(ctx, x, y, r, sweepAngle(speedKt(plane), 0, 180));
}

function drawAltimeter(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'ALTITUDE FT');
  ticks(ctx, x, y, r, 0, 1000, 100, 20, (v) => String(v / 100));
  const ft = altitudeFt(plane);
  needle(ctx, x, y, r * 0.62, sweepAngle((ft % 10000) / 10000, 0, 1) , '#ffb45e', 5);
  needle(ctx, x, y, r, sweepAngle((ft % 1000) / 1000, 0, 1));
  // Digital window.
  ctx.fillStyle = '#0e0c12';
  ctx.strokeStyle = 'rgba(255,190,120,0.5)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, x - 31, y + r * 0.34, 62, 22, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = 'bold 16px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(ft).padStart(4, '0'), x, y + r * 0.34 + 16);
}

function drawVsi(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'VERT SPEED');
  const fpm = plane.vspeed * 196.85;
  for (const v of [-2000, -1000, -500, 0, 500, 1000, 2000]) {
    const a = Math.PI + (v / 2000) * Math.PI * 0.78;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96);
    ctx.stroke();
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(v === 0 ? '0' : String(Math.abs(v) / 100), x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62);
  }
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = DIM;
  ctx.font = '9px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FT/MIN ×100', x, y + r * 0.52);
  const clamped = Math.max(-2000, Math.min(2000, fpm));
  needle(ctx, x, y, r, Math.PI + (clamped / 2000) * Math.PI * 0.78);
}

function drawHeadingGyro(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'HEADING');
  const hdg = (plane.heading * 180) / Math.PI;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.97, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate((-hdg * Math.PI) / 180);
  const points = [
    ['N', 0, '#ffb45e'], ['3', 30], ['6', 60], ['E', 90, '#ffe9c8'],
    ['12', 120], ['15', 150], ['S', 180, '#ffe9c8'], ['21', 210],
    ['24', 240], ['W', 270, '#ffe9c8'], ['30', 300], ['33', 330],
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [label, deg, colour] of points) {
    const a = ((deg - 90) * Math.PI) / 180;
    ctx.fillStyle = colour ?? DIM;
    ctx.font = `bold ${label.length === 1 ? 17 : 12}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(label, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
  }
  for (let deg = 0; deg < 360; deg += 10) {
    const a = ((deg - 90) * Math.PI) / 180;
    ctx.strokeStyle = 'rgba(255,233,200,0.7)';
    ctx.lineWidth = deg % 30 === 0 ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.lineTo(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97);
    ctx.stroke();
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  // Lubber line and miniature plane.
  ctx.fillStyle = '#ffb45e';
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.99);
  ctx.lineTo(x - 6, y - r * 0.82);
  ctx.lineTo(x + 6, y - r * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffb45e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.4, y + r * 0.06);
  ctx.lineTo(x + r * 0.4, y + r * 0.06);
  ctx.moveTo(x, y - r * 0.3);
  ctx.lineTo(x, y + r * 0.34);
  ctx.stroke();
}

function drawRpm(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'THROTTLE %');
  arcBand(ctx, x, y, r, 0, 100, 78, 100, '#e8c84a');
  ticks(ctx, x, y, r, 0, 100, 20, 10, (v) => String(v));
  needle(ctx, x, y, r, sweepAngle(plane.engineOut ? 0 : plane.throttle * 100, 0, 100));
}

function drawFuel(ctx, plane, x, y, r) {
  dialFace(ctx, x, y, r, 'FUEL');
  arcBand(ctx, x, y, r, 0, 100, 0, 18, '#e04a3a');
  ticks(ctx, x, y, r, 0, 100, 25, 12.5, (v) => (v === 0 ? 'E' : v === 50 ? '½' : v === 100 ? 'F' : ''));
  needle(ctx, x, y, r, sweepAngle(plane.fuel, 0, 100),
    plane.fuel < 18 ? '#ff6a55' : '#ffd9a0');
}

function lamp(ctx, x, y, w, label, state, colour) {
  // state: 'off' | 'on' | 'flash'
  ctx.fillStyle = '#241a16';
  roundRect(ctx, x, y, w, 27, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (state !== 'off') {
    ctx.fillStyle = colour;
    ctx.globalAlpha = state === 'flash' ? 0.95 : 0.88;
    roundRect(ctx, x + 2, y + 2, w - 4, 23, 4);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#2a1408';
  } else {
    ctx.fillStyle = 'rgba(220,190,150,0.4)';
  }
  ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 18.5);
}

export function drawPanel(ctx, plane, time) {
  // Panel slab with a stitched leather brow.
  const slab = ctx.createLinearGradient(0, PANEL_TOP, 0, 800);
  slab.addColorStop(0, '#3d2c22');
  slab.addColorStop(0.12, '#2c2019');
  slab.addColorStop(1, '#1c130e');
  ctx.fillStyle = slab;
  ctx.fillRect(0, PANEL_TOP, 1280, 800 - PANEL_TOP);
  ctx.fillStyle = '#54382a';
  ctx.fillRect(0, PANEL_TOP, 1280, 9);
  ctx.strokeStyle = 'rgba(255,205,150,0.5)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(0, PANEL_TOP + 4.5);
  ctx.lineTo(1280, PANEL_TOP + 4.5);
  ctx.stroke();
  ctx.setLineDash([]);
  // Warm backlight wash.
  const wash = ctx.createRadialGradient(640, 800, 80, 640, 800, 780);
  wash.addColorStop(0, 'rgba(255,170,90,0.14)');
  wash.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, PANEL_TOP, 1280, 800 - PANEL_TOP);

  const gy = 712;
  drawHorizon(ctx, plane, 104, gy, 57);
  drawAirspeed(ctx, plane, 240, gy, 57);
  drawAltimeter(ctx, plane, 376, gy, 57);
  drawVsi(ctx, plane, 492, gy, 46);
  drawHeadingGyro(ctx, plane, 792, gy, 57);
  drawRpm(ctx, plane, 928, gy, 57);
  drawFuel(ctx, plane, 1064, gy, 57);

  // Centre stack: compass strip over the warning lamps.
  drawCompassStrip(ctx, plane, 640, 664, 196);
  const flash = Math.sin(time * 9) > 0;
  lamp(ctx, 552, 692, 82, 'STALL', plane.stalled ? (flash ? 'flash' : 'off') : 'off', '#ff5040');
  lamp(ctx, 642, 692, 82, 'GEAR', plane.gearDown ? 'on' : 'off', '#57c46a');
  lamp(ctx, 552, 727, 82, plane.flaps ? `FLAP ${plane.flaps}` : 'FLAP',
    plane.flaps ? 'on' : 'off', '#ffb45e');
  lamp(ctx, 642, 727, 82, plane.engineOut ? 'ENG OUT' : 'FUEL',
    plane.engineOut ? (flash ? 'flash' : 'off') : plane.fuel < 18 ? 'on' : 'off',
    plane.engineOut ? '#ff5040' : '#ffb45e');

  // Placard and corner screws.
  ctx.fillStyle = 'rgba(255,220,170,0.75)';
  ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EMBERWASH COURIER · EW-7', 640, 782);
  for (const [sx, sy] of [[16, PANEL_TOP + 20], [1264, PANEL_TOP + 20], [16, 784], [1264, 784]]) {
    ctx.fillStyle = '#6a5138';
    ctx.beginPath();
    ctx.arc(sx, sy, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c2019';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy);
    ctx.lineTo(sx + 3, sy);
    ctx.stroke();
  }
}

function drawCompassStrip(ctx, plane, cx, cy, w) {
  ctx.fillStyle = '#17151d';
  roundRect(ctx, cx - w / 2, cy - 15, w, 30, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.45)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  const hdg = headingDeg(plane);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 3, cy - 15, w - 6, 30);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let raw = Math.floor((hdg - 55) / 10) * 10; raw <= hdg + 55; raw += 10) {
    const deg = ((raw % 360) + 360) % 360;
    const x = cx + (raw - hdg) * 1.85;
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg];
    ctx.strokeStyle = 'rgba(255,233,200,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, cy + 6);
    ctx.lineTo(x, cy + 13);
    ctx.stroke();
    if (cardinal || deg % 30 === 0) {
      ctx.fillStyle = cardinal ? AMBER : CREAM;
      ctx.font = `bold ${cardinal ? 16 : 12}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(cardinal ?? String(deg / 10), x, cy + 2);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffcf8a';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16);
  ctx.lineTo(cx - 6, cy - 6);
  ctx.lineTo(cx + 6, cy - 6);
  ctx.closePath();
  ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// --- heads-up display ----------------------------------------------------------
function hudBox(ctx, x, y, w, label, value, unit, sub) {
  ctx.fillStyle = 'rgba(24,14,20,0.62)';
  roundRect(ctx, x, y, w, 74, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,130,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 13, y + 22);
  ctx.fillStyle = '#fff3dc';
  ctx.font = 'bold 37px "Segoe UI", Arial, sans-serif';
  ctx.fillText(value, x + 12, y + 60);
  const valueW = ctx.measureText(value).width;
  ctx.fillStyle = DIM;
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText(unit, x + 16 + valueW, y + 60);
  if (sub) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,233,200,0.85)';
    ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
    ctx.fillText(sub, x + w - 11, y + 22);
    ctx.textAlign = 'left';
  }
}

function bar(ctx, x, y, w, label, frac, colour) {
  ctx.fillStyle = 'rgba(24,14,20,0.55)';
  roundRect(ctx, x, y, w, 21, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x + 52, y + 5, w - 60, 11, 4);
  ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) {
    roundRect(ctx, x + 52, y + 5, (w - 60) * Math.min(1, frac), 11, 4);
    ctx.fill();
  }
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 9, y + 15);
}

export function drawHud(ctx, scene, proj) {
  const { plane, mission, time } = scene;
  const aglFt = Math.max(0, Math.round(aglMetres(plane) * 3.28084));
  const vsArrow = plane.vspeed > 0.6 ? '▲' : plane.vspeed < -0.6 ? '▼' : '·';

  hudBox(ctx, 18, 16, 196, 'ALT', String(altitudeFt(plane)), 'ft', `${vsArrow} AGL ${aglFt}`);
  hudBox(ctx, 1066, 16, 196, 'SPD', String(speedKt(plane)), 'kt',
    plane.stalled ? 'STALL' : plane.gearDown ? 'GEAR ↓' : '');
  const hdg = String(headingDeg(plane)).padStart(3, '0');
  hudBox(ctx, 542, 16, 196, 'HDG', `${hdg}°`, '', compassWord(headingDeg(plane)));

  if (mission) {
    // Mission banner under the heading box.
    const obj = currentObjective(mission);
    const banner = scene.screen === 'debrief' ? '' :
      mission.finished ? 'Sortie complete' : obj ? obj.label : '';
    if (banner) {
      ctx.font = 'bold 19px "Segoe UI", Arial, sans-serif';
      const w = Math.min(860, ctx.measureText(banner).width + 52);
      ctx.fillStyle = 'rgba(24,14,20,0.66)';
      roundRect(ctx, 640 - w / 2, 100, w, 38, 19);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,196,130,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffe9c8';
      ctx.textAlign = 'center';
      ctx.fillText(banner, 640, 125);
      // Objective pips.
      const total = mission.objectives.length;
      for (let i = 0; i < total; i++) {
        const px = 640 + (i - (total - 1) / 2) * 22;
        ctx.fillStyle = mission.objectives[i].done ? '#57c46a' :
          i === mission.objectiveAt ? '#ffb45e' : 'rgba(255,233,200,0.35)';
        ctx.beginPath();
        ctx.arc(px, 152, i === mission.objectiveAt ? 6 : 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Score, clock, fuel and hull down the left under ALT.
    ctx.fillStyle = 'rgba(24,14,20,0.55)';
    roundRect(ctx, 18, 100, 196, 44, 9);
    ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SCORE', 30, 119);
    ctx.fillText('TIME', 128, 119);
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(mission.score), 30, 141);
    ctx.fillText(formatTime(mission.time), 128, 141);
    bar(ctx, 18, 152, 196, 'FUEL', plane.fuel / 100,
      plane.fuel < 18 ? '#ff6a55' : '#ffb45e');
    bar(ctx, 18, 179, 196, 'HULL', plane.hull / 100,
      plane.hull < 40 ? '#ff6a55' : '#57c46a');

    // Objective marker: a diamond on the target with its distance.
    if (obj && !mission.finished) {
      drawObjectiveMarker(ctx, plane, obj, proj, time);
    }

    // Toasts from the director.
    const recent = mission.messages.filter((m) => time - m.at < 4.2);
    recent.forEach((m, i) => {
      const age = time - m.at;
      const alpha = age > 3.4 ? Math.max(0, 1 - (age - 3.4) / 0.8) : 1;
      ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      const w = ctx.measureText(m.text).width + 44;
      const y = 560 - (recent.length - 1 - i) * 46;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(24,14,20,0.72)';
      roundRect(ctx, 640 - w / 2, y, w, 38, 19);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,196,130,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffe9c8';
      ctx.textAlign = 'center';
      ctx.fillText(m.text, 640, y + 26);
      ctx.globalAlpha = 1;
    });
  }

  // Warnings that must not be missed.
  if (plane.stalled && Math.sin(time * 10) > -0.2) {
    ctx.fillStyle = 'rgba(160,30,22,0.88)';
    roundRect(ctx, 540, 196, 200, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 27px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL', 640, 227);
  } else if (!plane.gearDown && aglMetres(plane) < 46 && !plane.onGround &&
             mission && currentObjective(mission)?.type === 'land') {
    ctx.fillStyle = 'rgba(150,92,16,0.88)';
    roundRect(ctx, 515, 196, 250, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GEAR UP — press G', 640, 226);
  }

  // Quiet control reminder above the panel.
  ctx.fillStyle = 'rgba(255,233,200,0.72)';
  ctx.font = 'bold 13.5px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('W/S throttle · Arrows/mouse fly · F flaps · G gear · Space drop · C camera · P pause', 18, PANEL_TOP - 12);
}

function compassWord(deg) {
  const words = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return words[Math.round(deg / 45) % 8];
}

function drawObjectiveMarker(ctx, plane, obj, proj, time) {
  const dist = Math.hypot(plane.x - obj.x, plane.z - obj.z);
  const p = proj.point(obj.x, obj.y, obj.z);
  const label = obj.type === 'ring' ? 'RING' : obj.type === 'pickup' ? 'RESCUE' :
    obj.type === 'drop' ? 'CLINIC' : 'STRIP';
  let mx, my, clamped = false;
  if (p && p.x > 40 && p.x < 1240 && p.y > 90 && p.y < 610) {
    mx = p.x; my = p.y;
  } else {
    // Clamp to the frame edge with a bearing arrow.
    const bearing = Math.atan2(obj.x - plane.x, obj.z - plane.z);
    let rel = bearing - plane.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    mx = 640 + Math.sin(rel) * 520;
    my = 320 - Math.cos(rel) * 190;
    mx = Math.max(70, Math.min(1210, mx));
    my = Math.max(170, Math.min(560, my));
    clamped = true;
  }
  const pulse = 1 + Math.sin(time * 4.2) * 0.14;
  const r = 17 * pulse;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#7df0dc';
  ctx.lineWidth = 3;
  ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
  ctx.restore();
  ctx.fillStyle = '#7df0dc';
  ctx.beginPath();
  ctx.arc(mx, my, 3.4, 0, Math.PI * 2);
  ctx.fill();
  const text = `${label} ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`;
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(text).width + 22;
  ctx.fillStyle = 'rgba(16,26,28,0.72)';
  roundRect(ctx, mx - w / 2, my + 24, w, 26, 13);
  ctx.fill();
  ctx.fillStyle = '#c9fff2';
  ctx.textAlign = 'center';
  ctx.fillText(text, mx, my + 42);
  if (clamped) {
    ctx.fillStyle = '#7df0dc';
    ctx.font = 'bold 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText('➤', mx, my - 26);
  }
}
