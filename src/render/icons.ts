import { C, roundRect } from './ui';

/** Small moving pictures, so an instruction can be understood before it is read. All are drawn around their centre, `s` pixels tall. */

export type Input = 'mouse' | 'touch' | 'keys';

function place(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, draw: () => void) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 100, s / 100); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = C.white; draw(); ctx.restore();
}
/** Pressed for a moment, then up again, about once a second. */
const pressed = (now: number) => now % 1100 < 260;

function mouseBody(ctx: CanvasRenderingContext2D, down: boolean, color: string) {
  if (down) {
    ctx.save(); roundRect(ctx, -32, -50, 64, 100, 32); ctx.clip(); ctx.fillStyle = color; ctx.fillRect(-32, -50, 32, 44); ctx.restore();
    ctx.save(); ctx.strokeStyle = color; for (const a of [-2.75, -2.25, -1.75]) { ctx.beginPath(); ctx.moveTo(-10 + Math.cos(a) * 52, -26 + Math.sin(a) * 40); ctx.lineTo(-10 + Math.cos(a) * 70, -26 + Math.sin(a) * 56); ctx.stroke(); } ctx.restore();
  }
  roundRect(ctx, -32, -50, 64, 100, 32); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-32, -6); ctx.lineTo(32, -6); ctx.moveTo(0, -50); ctx.lineTo(0, -6); ctx.stroke();
}

/** What to press, for whatever the player is using: the left mouse button, a tap, or the space bar. */
export function clickIcon(ctx: CanvasRenderingContext2D, input: Input, x: number, y: number, s: number, now: number, color: string = C.mint) {
  const down = pressed(now);
  place(ctx, x, y, s, () => {
    if (input === 'mouse') return mouseBody(ctx, down, color);
    if (input === 'touch') {
      const k = (now % 1100) / 1100;
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, down ? 24 : 18, 0, 7); ctx.fill();
      ctx.strokeStyle = color; ctx.globalAlpha *= 1 - k; ctx.beginPath(); ctx.arc(0, 0, 24 + k * 30, 0, 7); ctx.stroke();
      return;
    }
    const dy = down ? 6 : 0;
    if (down) { ctx.fillStyle = color; roundRect(ctx, -80, -24 + dy, 160, 48, 12); ctx.fill(); }
    roundRect(ctx, -80, -24 + dy, 160, 48, 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-34, 2 + dy); ctx.lineTo(-34, 10 + dy); ctx.lineTo(34, 10 + dy); ctx.lineTo(34, 2 + dy); ctx.stroke();
  });
}

/** A mouse sliding from side to side. */
export function moveIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, now: number) {
  place(ctx, x + Math.sin(now / 520) * s * 0.16, y, s * 0.86, () => mouseBody(ctx, false, C.mint));
}

export function headphonesIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, now: number) {
  place(ctx, x, y, s, () => {
    ctx.beginPath(); ctx.arc(0, 4, 38, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = C.cyan;
    for (const k of [-1, 1]) {
      const on = Math.sin(now / 380) * k > 0;
      ctx.globalAlpha = on ? 1 : 0.45; roundRect(ctx, k * 38 - 10, 2, 20, 38, 9); ctx.fill();
    }
  });
}

/** Turn until the footsteps are in the crosshair, then click. */
export function aimIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, now: number) {
  const t = (now % 2600) / 2600, off = Math.max(0, 1 - t * 2) ** 2 * 44, hit = t > 0.62 && t < 0.85;
  place(ctx, x, y, s, () => {
    ctx.strokeStyle = hit ? C.mint : C.white;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, 7); ctx.stroke();
    for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * 38, 0); ctx.lineTo(k * 50, 0); ctx.stroke(); }
    ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(off, 0, hit ? 15 : 11, 0, 7); ctx.fill();
  });
}
