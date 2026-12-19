// hud-screens.js — title, pause and debrief cards over the live canyon.
//
// The title floats over the plane already flying the river at dusk, so the
// first thing a pilot sees is the game itself. Mission cards are clickable
// (and keys 1–4 work too); the debrief grades the sortie beside the parked
// plane on the strip.

import { MISSIONS, formatTime, loadBest } from './mission-director.js';
import { CONTROL_CARD } from './input-controls.js';
import { roundRect } from './instrument-panel.js';

const CREAM = '#ffe9c8';
const AMBER = '#ffb45e';
const DIM = '#d8b98f';

// Card geometry shared with main.js click handling.
export function missionCardRects() {
  return MISSIONS.map((_, i) => ({ x: 56, y: 252 + i * 86, w: 540, h: 76 }));
}

export function drawTitle(ctx, time, hoverIndex = -1) {
  // Soft shade on the left so cards read over bright canyon walls.
  const shadeGrad = ctx.createLinearGradient(0, 0, 760, 0);
  shadeGrad.addColorStop(0, 'rgba(20,10,22,0.66)');
  shadeGrad.addColorStop(1, 'rgba(20,10,22,0)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, 760, 800);

  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText('D U S K   C O U R I E R   S E R V I C E', 58, 74);
  ctx.fillStyle = '#fff3dc';
  ctx.font = 'bold 63px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Emberwash', 54, 136);
  ctx.fillText('Courier', 54, 198);
  ctx.fillStyle = CREAM;
  ctx.font = '19px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Four sorties over a red-rock canyon before the light goes.', 58, 230);

  const rects = missionCardRects();
  MISSIONS.forEach((mission, i) => {
    const r = rects[i];
    const hover = i === hoverIndex;
    ctx.fillStyle = hover ? 'rgba(84,44,30,0.92)' : 'rgba(30,18,26,0.82)';
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.strokeStyle = hover ? '#ffcf8a' : 'rgba(255,196,130,0.5)';
    ctx.lineWidth = hover ? 2.4 : 1.4;
    ctx.stroke();
    // Number badge.
    ctx.fillStyle = hover ? '#ffb45e' : 'rgba(255,180,94,0.28)';
    ctx.beginPath();
    ctx.arc(r.x + 34, r.y + r.h / 2, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hover ? '#33190a' : CREAM;
    ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), r.x + 34, r.y + r.h / 2 + 7);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 23px "Segoe UI", Arial, sans-serif';
    ctx.fillText(mission.title, r.x + 68, r.y + 30);
    ctx.fillStyle = DIM;
    ctx.font = '15.5px "Segoe UI", Arial, sans-serif';
    wrapText(ctx, mission.brief, r.x + 68, r.y + 53, r.w - 190, 19, 1);
    const best = loadBest(i);
    ctx.textAlign = 'right';
    ctx.fillStyle = best ? AMBER : 'rgba(216,185,143,0.55)';
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(best ? `BEST ${best}` : 'NOT FLOWN', r.x + r.w - 16, r.y + 30);
    ctx.fillStyle = 'rgba(216,185,143,0.8)';
    ctx.font = '13px "Segoe UI", Arial, sans-serif';
    ctx.fillText(mission.reward, r.x + r.w - 16, r.y + 53);
    ctx.textAlign = 'left';
  });

  // Controls card, bottom right over the panel brow.
  const cx = 852, cy = 356, cw = 372;
  ctx.fillStyle = 'rgba(24,14,20,0.78)';
  roundRect(ctx, cx, cy, cw, 252, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,130,0.45)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText('CONTROLS', cx + 18, cy + 28);
  ctx.font = '14.5px "Segoe UI", Arial, sans-serif';
  CONTROL_CARD.slice(0, 9).forEach(([key, what], i) => {
    const y = cy + 54 + i * 22;
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(key, cx + 18, y);
    ctx.fillStyle = DIM;
    ctx.font = '14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(what, cx + 132, y);
  });

  const blink = Math.sin(time * 3.2) > -0.35;
  if (blink) {
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press 1–4 or click a sortie to fly', 640, 618);
    ctx.textAlign = 'left';
  }
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(16,8,18,0.55)';
  ctx.fillRect(0, 0, 1280, 632);
  const x = 390, y = 150, w = 500, h = 400;
  ctx.fillStyle = 'rgba(28,17,24,0.94)';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,130,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3dc';
  ctx.font = 'bold 38px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Paused', 640, y + 58);
  ctx.fillStyle = DIM;
  ctx.font = '16px "Segoe UI", Arial, sans-serif';
  ctx.fillText('The canyon waits. The light, mostly, does too.', 640, y + 88);
  ctx.textAlign = 'left';
  CONTROL_CARD.forEach(([key, what], i) => {
    const ly = y + 128 + i * 21;
    ctx.fillStyle = '#fff3dc';
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(key, x + 52, ly);
    ctx.fillStyle = DIM;
    ctx.font = '14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(what, x + 196, ly);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText('P resume · R restart · Esc title', 640, y + h - 22);
  ctx.textAlign = 'left';
}

export function drawDebrief(ctx, mission, plane, isNewBest) {
  const d = mission.debrief;
  if (!d) return;
  // Card on the right; the parked (or wrecked) plane stays in frame left.
  const x = 688, y = 92, w = 528;
  const lines = d.lines.slice(0, 7);
  const h = 300 + lines.length * 27;
  ctx.fillStyle = 'rgba(26,15,24,0.93)';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = d.outcome === 'complete' ? 'rgba(255,207,138,0.85)' : 'rgba(255,110,90,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText(d.outcome === 'complete' ? 'SORTIE DEBRIEF' : 'SORTIE LOST', x + 28, y + 38);
  ctx.fillStyle = '#fff3dc';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.fillText(d.title, x + 28, y + 74);

  // Grade medallion.
  const gx = x + w - 82, gy = y + 78;
  const gradeColour = { S: '#ffd94a', A: '#57c46a', B: '#7dc9e8', C: '#ffb45e', D: '#ff8a6a' }[d.grade] ?? '#c9a87e';
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath();
  ctx.arc(gx, gy, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = gradeColour;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.fillStyle = gradeColour;
  ctx.font = 'bold 52px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(d.grade, gx, gy + 19);
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
  ctx.fillText('GRADE', gx, gy + 66);
  ctx.textAlign = 'left';

  ctx.fillStyle = DIM;
  ctx.font = '16px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Time ${formatTime(d.time)} · Fuel ${Math.round(plane.fuel)}% · Hull ${Math.round(plane.hull)}%`, x + 28, y + 106);

  ctx.strokeStyle = 'rgba(255,196,130,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 28, y + 126);
  ctx.lineTo(x + w - 28, y + 126);
  ctx.stroke();

  ctx.font = '17px "Segoe UI", Arial, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 && d.outcome === 'complete' ? '#ffe9c8' : DIM;
    ctx.fillText(`•  ${line}`, x + 28, y + 158 + i * 27);
  });

  const scoreY = y + 158 + lines.length * 27 + 16;
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
  ctx.fillText(isNewBest ? 'NEW BEST SCORE' : 'TOTAL SCORE', x + 28, scoreY);
  ctx.fillStyle = '#fff3dc';
  ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
  ctx.fillText(String(d.total), x + 28, scoreY + 48);
  ctx.fillStyle = DIM;
  ctx.font = '15.5px "Segoe UI", Arial, sans-serif';
  ctx.fillText('R fly it again · 1–4 another sortie · Esc title', x + 28, scoreY + 80);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}
