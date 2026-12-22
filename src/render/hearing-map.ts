import { C, text } from './ui';

export interface MapShot { aim: number; az: number }
const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
export const polar = (cx: number, cy: number, r: number, az: number): [number, number] => [cx + Math.cos(rad(az)) * r, cy + Math.sin(rad(az)) * r];

/** The half-circle in front of the player, marked like a clock, the way teammates call directions. */
export function frontArc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, labelPx: number, rings: readonly number[] = [1]) {
  ctx.save();
  for (const k of rings) {
    ctx.strokeStyle = k === 1 ? 'rgba(200,222,255,0.42)' : 'rgba(200,222,255,0.15)'; ctx.lineWidth = k === 1 ? 3 : 2;
    ctx.beginPath(); ctx.arc(cx, cy, r * k, rad(-90), rad(90)); ctx.stroke();
  }
  for (let a = -90; a <= 90; a += 10) {
    const major = a % 30 === 0, [x0, y0] = polar(cx, cy, r, a), [x1, y1] = polar(cx, cy, r + (major ? 18 : 8), a);
    ctx.strokeStyle = major ? 'rgba(226,236,252,0.6)' : 'rgba(226,236,252,0.24)'; ctx.lineWidth = major ? 3 : 2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (major) { const [x, y] = polar(cx, cy, r + 26 + labelPx * 0.75, a); text(ctx, String(((a / 30 + 12 - 1) % 12) + 1), x, y, labelPx, { align: 'center', baseline: 'middle', color: C.dim, weight: 700 }); }
  }
  ctx.restore();
}

/** Every shot of a run: amber where the walker was, cyan where the player pointed, and the gap between them. */
export function hearingMap(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, shots: readonly MapShot[], shown = 1) {
  frontArc(ctx, cx, cy, r, 26);
  const n = Math.max(1, shots.length);
  shots.forEach((s, i) => {
    const k = Math.min(1, Math.max(0, shown * n - i));
    if (k <= 0) return;
    const rr = r * (0.3 + (0.62 * (i + 0.5)) / n), aim = s.az + (s.aim - s.az) * k;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 2);
    ctx.lineWidth = 10; ctx.lineCap = 'butt'; ctx.strokeStyle = 'rgba(255,180,84,0.34)';
    ctx.beginPath(); ctx.arc(cx, cy, rr, rad(Math.min(s.az, aim)), rad(Math.max(s.az, aim))); ctx.stroke();
    const [ax, ay] = polar(cx, cy, rr, aim), [wx, wy] = polar(cx, cy, rr, s.az);
    ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(wx, wy, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = C.cyan; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(ax, ay, 14, 0, 7); ctx.stroke();
    ctx.restore();
  });
  ctx.save(); ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, 7); ctx.fill(); ctx.restore();
}

export function mapKey(ctx: CanvasRenderingContext2D, cx: number, y: number, you = 'You') {
  ctx.save();
  ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(cx - 172, y - 8, 10, 0, 7); ctx.fill();
  text(ctx, 'Footsteps', cx - 152, y, 26, { weight: 600, color: C.dim });
  ctx.strokeStyle = C.cyan; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx + 56, y - 8, 11, 0, 7); ctx.stroke();
  text(ctx, you, cx + 78, y, 26, { weight: 600, color: C.dim });
  ctx.restore();
}
