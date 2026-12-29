// chart.js — the 7-day line under /crypto, drawn with the same canvas and font as the profile card.

import { cardCanvas, CARD_FONT } from '../profileCard.js';

const WIDTH = 760;
const HEIGHT = 300;

/** points: [{ at, value }] oldest first. Returns a PNG buffer or null when the canvas module is missing. */
export async function drawChart(points, { label, color = '#2ecc71' }) {
  const made = await cardCanvas(WIDTH, HEIGHT);
  if (!made) return null;
  const { card, ctx } = made;
  const left = 78;
  const right = WIDTH - 18;
  const top = 40;
  const bottom = HEIGHT - 34;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || high || 1;
  const x = (index) => left + (right - left) * index / (points.length - 1);
  const y = (value) => bottom - (bottom - top) * (value - low) / span;

  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.font = `400 13px ${CARD_FONT}`;
  ctx.textAlign = 'right';
  for (let step = 0; step <= 4; step += 1) {
    const value = low + span * step / 4;
    ctx.fillStyle = '#7d8590';
    ctx.fillText(value.toLocaleString('en-US', { maximumFractionDigits: value < 10 ? 4 : 0 }), left - 10, y(value) + 4);
    ctx.fillStyle = '#ffffff14';
    ctx.fillRect(left, y(value), right - left, 1);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7d8590';
  for (let step = 0; step <= 6; step += 1) {
    const index = Math.round((points.length - 1) * step / 6);
    ctx.fillText(new Date(points[index].at).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Warsaw' }), Math.min(right - 16, Math.max(left + 16, x(index))), HEIGHT - 12);
  }
  ctx.fillStyle = color;
  ctx.fillRect(WIDTH / 2 - 46, 14, 26, 11);
  ctx.textAlign = 'left';
  ctx.fillText(label, WIDTH / 2 - 12, 24);

  ctx.beginPath();
  points.forEach((point, index) => (index ? ctx.lineTo(x(index), y(point.value)) : ctx.moveTo(x(0), y(point.value))));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  fill.addColorStop(0, `${color}40`);
  fill.addColorStop(1, `${color}00`);
  ctx.fillStyle = fill;
  ctx.fill();
  return card.encode('png');
}
