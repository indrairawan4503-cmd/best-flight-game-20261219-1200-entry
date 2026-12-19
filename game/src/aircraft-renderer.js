// aircraft-renderer.js — the courier plane herself, drawn big in frame.
//
// Chase view from behind and slightly above: cream-and-ember livery, high
// wing with dihedral, glass canopy with a dusk glint, spinning prop blur,
// nav lights and a white tail strobe. She banks, pitches and buffets with
// the flight model, drops her gear and flaps when told, and trails smoke
// when the hull is hurt. Cockpit view draws the cowling and prop instead.

const CREAM = '#f4e3c2';
const CREAM_SHADE = '#dfc49c';
const EMBER = '#e8641e';
const EMBER_DARK = '#b84a14';
const TEAL = '#1e6f73';

export function drawAircraft(ctx, plane, time) {
  const shakeX = Math.sin(time * 41) * plane.buffet * 3.2;
  const shakeY = Math.cos(time * 37) * plane.buffet * 2.6;
  const cx = 640 + shakeX;
  const cy = 452 - plane.pitch * 86 + shakeY;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.84);
  ctx.scale(1, 1 - Math.abs(plane.pitch) * 0.16);

  drawPropBlur(ctx, plane, time, 0, -128, 96, 21);
  drawWing(ctx, plane, time);
  drawTailplane(ctx, plane);
  drawFuselage(ctx, plane, time);
  drawFin(ctx, plane);
  if (plane.gearDown || plane.onGround) drawGear(ctx, plane);
  drawNavLights(ctx, time);
  ctx.restore();

  if (plane.hull < 55 && !plane.onGround) drawDamageSmoke(ctx, plane, time, cx, cy);
}

function drawPropBlur(ctx, plane, time, x, y, rx, ry) {
  const spin = plane.engineOut ? 0.25 : 1;
  ctx.save();
  ctx.translate(x, y);
  // Translucent disc of the prop arc.
  const disc = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
  disc.addColorStop(0, 'rgba(60,44,40,0.10)');
  disc.addColorStop(0.78, 'rgba(60,44,40,0.16)');
  disc.addColorStop(0.97, 'rgba(255,220,180,0.30)');
  disc.addColorStop(1, 'rgba(255,220,180,0)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // Three blades, smeared by rotation.
  ctx.strokeStyle = `rgba(46,34,32,${0.5 * spin})`;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + (i * Math.PI * 2) / 3;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * rx * 0.16, Math.sin(a) * ry * 0.16);
    ctx.lineTo(Math.cos(a) * rx * 0.96, Math.sin(a) * ry * 0.96);
    ctx.stroke();
    // Pale tip arc each blade leaves behind.
    ctx.strokeStyle = 'rgba(255,230,190,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.96, ry * 0.96, 0, a - 0.5, a);
    ctx.stroke();
    ctx.strokeStyle = `rgba(46,34,32,${0.5 * spin})`;
  }
  ctx.restore();
}

function drawWing(ctx, plane, time) {
  // Main wing: swept, dihedral tips raised, ember tips over cream.
  const flapDrop = plane.flaps * 7;
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(side * 30, 0, side * 292, 0);
    grad.addColorStop(0, CREAM);
    grad.addColorStop(0.72, CREAM_SHADE);
    grad.addColorStop(1, '#c9a878');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 26, -22);
    ctx.quadraticCurveTo(side * 170, -40, side * 282, -58);
    ctx.quadraticCurveTo(side * 298, -56, side * 294, -38);
    ctx.quadraticCurveTo(side * 200, -6, side * 120, 16 + flapDrop);
    ctx.lineTo(side * 30, 30 + flapDrop);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,54,34,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Ember wingtip cap.
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.moveTo(side * 238, -52);
    ctx.quadraticCurveTo(side * 282, -58, side * 294, -44);
    ctx.quadraticCurveTo(side * 296, -34, side * 262, -22);
    ctx.quadraticCurveTo(side * 246, -34, side * 238, -52);
    ctx.closePath();
    ctx.fill();

    // Teal cheat stripe along the spar.
    ctx.strokeStyle = TEAL;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 34, -8);
    ctx.quadraticCurveTo(side * 160, -24, side * 252, -40);
    ctx.stroke();

    // Aileron hinge line and flap section, deflecting with the flaps.
    ctx.strokeStyle = 'rgba(90,54,34,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 128, 12 + flapDrop);
    ctx.quadraticCurveTo(side * 205, -8 + flapDrop * 0.4, side * 272, -30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 128, 12 + flapDrop);
    ctx.lineTo(side * 126, -16);
    ctx.stroke();

    // Wing strut down to the fuselage.
    ctx.strokeStyle = '#8a6a4c';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(side * 118, 2);
    ctx.lineTo(side * 30, 58);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,214,0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 118, 0);
    ctx.lineTo(side * 30, 56);
    ctx.stroke();
  }
  // Centre-section fairing over the cabin.
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.ellipse(0, -14, 52, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,54,34,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawTailplane(ctx, plane) {
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(side * 10, 0, side * 126, 0);
    grad.addColorStop(0, CREAM);
    grad.addColorStop(1, CREAM_SHADE);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 12, 116);
    ctx.quadraticCurveTo(side * 76, 104, side * 122, 96);
    ctx.quadraticCurveTo(side * 132, 98, side * 128, 112);
    ctx.quadraticCurveTo(side * 72, 130, side * 14, 140);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,54,34,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Elevator hinge + ember tip.
    ctx.beginPath();
    ctx.moveTo(side * 20, 132);
    ctx.quadraticCurveTo(side * 74, 120, side * 120, 108);
    ctx.stroke();
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.moveTo(side * 104, 100);
    ctx.quadraticCurveTo(side * 122, 96, side * 128, 104);
    ctx.quadraticCurveTo(side * 128, 112, side * 112, 116);
    ctx.quadraticCurveTo(side * 104, 108, side * 104, 100);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFuselage(ctx, plane, time) {
  // Tapered body from spinner to tail post, lit from the west (left).
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#fbeed2');
  body.addColorStop(0.45, CREAM);
  body.addColorStop(0.8, CREAM_SHADE);
  body.addColorStop(1, '#c4a075');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -134);
  ctx.quadraticCurveTo(30, -122, 40, -84);
  ctx.quadraticCurveTo(47, -40, 44, 6);
  ctx.quadraticCurveTo(38, 62, 24, 108);
  ctx.quadraticCurveTo(15, 134, 0, 146);
  ctx.quadraticCurveTo(-15, 134, -24, 108);
  ctx.quadraticCurveTo(-38, 62, -44, 6);
  ctx.quadraticCurveTo(-47, -40, -40, -84);
  ctx.quadraticCurveTo(-30, -122, 0, -134);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,54,34,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Ember cheatlines sweeping back along both flanks.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = EMBER;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(side * 36, -70);
    ctx.quadraticCurveTo(side * 44, -6, side * 30, 66);
    ctx.quadraticCurveTo(side * 22, 104, side * 10, 132);
    ctx.stroke();
    ctx.strokeStyle = TEAL;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 33, -62);
    ctx.quadraticCurveTo(side * 40, -2, side * 26, 62);
    ctx.stroke();
  }

  // Engine cowling cheeks and exhaust stubs.
  ctx.fillStyle = EMBER_DARK;
  ctx.beginPath();
  ctx.ellipse(0, -116, 27, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a3c12';
  ctx.beginPath();
  ctx.ellipse(-9, -120, 10, 7, -0.4, 0, Math.PI * 2);
  ctx.ellipse(9, -120, 10, 7, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Spinner.
  ctx.fillStyle = '#f7ead0';
  ctx.beginPath();
  ctx.ellipse(0, -130, 9, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.ellipse(0, -138, 5, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Canopy: teal glass, frame bars, and a hard dusk glint.
  const glass = ctx.createLinearGradient(-30, -70, 30, 10);
  glass.addColorStop(0, '#9fd8d4');
  glass.addColorStop(0.35, '#2e7f8c');
  glass.addColorStop(0.75, '#173f52');
  glass.addColorStop(1, '#0f2c3e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.quadraticCurveTo(29, -70, 31, -34);
  ctx.quadraticCurveTo(31, 2, 16, 16);
  ctx.quadraticCurveTo(0, 24, -16, 16);
  ctx.quadraticCurveTo(-31, 2, -31, -34);
  ctx.quadraticCurveTo(-29, -70, 0, -78);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,230,210,0.75)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.lineTo(0, 18);
  ctx.moveTo(-30, -36);
  ctx.quadraticCurveTo(0, -28, 30, -36);
  ctx.stroke();
  // Glint: a bright slash that slides a little with bank.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, -32, 30, 46, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,226,170,0.55)';
  ctx.beginPath();
  const gx = -14 + plane.bank * 16;
  ctx.moveTo(gx, -80);
  ctx.lineTo(gx + 13, -80);
  ctx.lineTo(gx - 6, 20);
  ctx.lineTo(gx - 17, 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Pilot silhouette, headrest and shoulders under the glass.
  ctx.fillStyle = 'rgba(24,20,28,0.88)';
  ctx.beginPath();
  ctx.ellipse(0, -6, 15, 13, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -22, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9502a'; // flying cap
  ctx.beginPath();
  ctx.arc(0, -25, 9.5, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();

  // Cargo pod under the belly and panel lines aft.
  ctx.fillStyle = '#d9ba8e';
  ctx.beginPath();
  ctx.ellipse(0, 52, 21, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,54,34,0.45)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,54,34,0.35)';
  for (const y of [84, 104, 122]) {
    ctx.beginPath();
    ctx.moveTo(-20 + (y - 84) * 0.16, y);
    ctx.quadraticCurveTo(0, y + 6, 20 - (y - 84) * 0.16, y);
    ctx.stroke();
  }
  // Dorsal antenna mast and wire to the fin.
  ctx.strokeStyle = 'rgba(50,36,30,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 30);
  ctx.lineTo(0, 14);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.quadraticCurveTo(2, 70, 0, 104);
  ctx.stroke();
}

function drawFin(ctx, plane) {
  // Vertical fin rising toward the camera, rudder hinged behind.
  const grad = ctx.createLinearGradient(-10, 0, 12, 0);
  grad.addColorStop(0, EMBER);
  grad.addColorStop(1, EMBER_DARK);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-3, 58);
  ctx.quadraticCurveTo(-11, 96, -9, 138);
  ctx.quadraticCurveTo(-4, 152, 4, 152);
  ctx.quadraticCurveTo(11, 150, 10, 132);
  ctx.quadraticCurveTo(8, 92, 5, 60);
  ctx.quadraticCurveTo(0, 50, -3, 58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,40,20,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Cream flash and registration.
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-8, 92);
  ctx.lineTo(9, 88);
  ctx.lineTo(10, 104);
  ctx.lineTo(-9, 108);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5a3320';
  ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EW-7', 0, 102);
  // Rudder hinge, deflecting with bank a touch (coordinated turn).
  ctx.strokeStyle = 'rgba(80,40,20,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(4 + plane.bank * 3, 66);
  ctx.quadraticCurveTo(7 + plane.bank * 3, 108, 5 + plane.bank * 3, 146);
  ctx.stroke();
}

function drawGear(ctx, plane) {
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#6a5138';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(side * 34, 34);
    ctx.lineTo(side * 58, 84);
    ctx.stroke();
    ctx.strokeStyle = '#8a6a4c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 20, 52);
    ctx.lineTo(side * 58, 84);
    ctx.stroke();
    // Wheel with spat fairing and hub.
    ctx.fillStyle = '#2c2422';
    ctx.beginPath();
    ctx.ellipse(side * 60, 94, 11, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.ellipse(side * 60, 86, 12, 13, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    ctx.fillStyle = '#e8ddca';
    ctx.beginPath();
    ctx.arc(side * 60, 96, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tail wheel.
  ctx.strokeStyle = '#6a5138';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, 140);
  ctx.lineTo(0, 156);
  ctx.stroke();
  ctx.fillStyle = '#2c2422';
  ctx.beginPath();
  ctx.ellipse(0, 160, 5, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawNavLights(ctx, time) {
  // Port red, starboard green, tail strobe double-flash.
  const lights = [
    { x: -294, y: -44, colour: '#ff3b30' },
    { x: 294, y: -44, colour: '#35e065' },
  ];
  for (const l of lights) {
    const glow = ctx.createRadialGradient(l.x, l.y, 1, l.x, l.y, 22);
    glow.addColorStop(0, l.colour);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = l.colour;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(l.x - 1.2, l.y - 1.2, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  const phase = time % 1.4;
  if (phase < 0.07 || (phase > 0.16 && phase < 0.23)) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(0, 150, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(0, 150, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Red anti-collision beacon on the fin, slow pulse.
  if (Math.sin(time * 4.4) > 0.55) {
    ctx.fillStyle = '#ff5040';
    ctx.beginPath();
    ctx.arc(0, 56, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDamageSmoke(ctx, plane, time, cx, cy) {
  for (let i = 0; i < 10; i++) {
    const t = (time * 0.55 + i / 10) % 1;
    const x = cx + Math.sin(i * 2.7 + time * 2) * 10 + plane.bank * -60 * t;
    const y = cy - 96 + t * 190;
    const r = 7 + t * 30;
    ctx.fillStyle = `rgba(44,36,40,${0.34 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Cockpit view: cowling, prop arc and windshield posts over the panel.
export function drawCockpitNose(ctx, plane, time) {
  const shakeX = Math.sin(time * 41) * plane.buffet * 2.4;
  ctx.save();
  ctx.translate(640 + shakeX, 0);
  ctx.rotate(plane.bank * 0.30);

  drawPropBlur(ctx, plane, time, 0, 468, 300, 128);

  // Cowling top sweeping down to the glareshield.
  const cowl = ctx.createLinearGradient(-190, 0, 190, 0);
  cowl.addColorStop(0, '#a83e12');
  cowl.addColorStop(0.5, EMBER);
  cowl.addColorStop(1, '#8a3410');
  ctx.fillStyle = cowl;
  ctx.beginPath();
  ctx.moveTo(-196, 660);
  ctx.quadraticCurveTo(-150, 520, -62, 478);
  ctx.quadraticCurveTo(0, 458, 62, 478);
  ctx.quadraticCurveTo(150, 520, 196, 660);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,34,16,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Cream centre stripe and fasteners.
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-17, 660);
  ctx.quadraticCurveTo(-12, 540, -6, 482);
  ctx.lineTo(6, 482);
  ctx.quadraticCurveTo(12, 540, 17, 660);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(70,40,24,0.8)';
  for (let i = 0; i < 6; i++) {
    const y = 510 + i * 26;
    ctx.beginPath();
    ctx.arc(-52 - i * 9, y, 2.4, 0, Math.PI * 2);
    ctx.arc(52 + i * 9, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Spinner hub.
  ctx.fillStyle = '#f7ead0';
  ctx.beginPath();
  ctx.ellipse(0, 470, 17, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Windshield posts and top rail.
  ctx.strokeStyle = '#3a2c26';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-618, 660);
  ctx.quadraticCurveTo(-520, 300, -430, 66);
  ctx.moveTo(618, 660);
  ctx.quadraticCurveTo(520, 300, 430, 66);
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-430, 66);
  ctx.quadraticCurveTo(0, 22, 430, 66);
  ctx.stroke();
  // Glass sheen.
  ctx.fillStyle = 'rgba(180,220,225,0.07)';
  ctx.beginPath();
  ctx.moveTo(-430, 66);
  ctx.quadraticCurveTo(0, 22, 430, 66);
  ctx.quadraticCurveTo(520, 300, 618, 660);
  ctx.lineTo(-618, 660);
  ctx.quadraticCurveTo(-520, 300, -430, 66);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
