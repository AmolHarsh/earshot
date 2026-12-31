import type { Gait } from '../config';
import { project } from './storm';

export interface Figure { kind: 'walker' | 'bell'; az: number; dist: number; glow: number; hit?: number; gait?: Gait }

/** Width and height next to an ordinary walker, so what you see fits what you heard. */
export const BUILD: Record<Gait, readonly [number, number]> = { boots: [1, 1], light: [0.76, 0.86], heavy: [1.42, 1.1] };

/** Draws the walkers and bells the lightning reveals. Original characters: hooded storm walkers with a single lamp for a face. */
export class Figures {
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;

  render(list: readonly Figure[], yaw: number, now: number, aspect: number): HTMLCanvasElement | null {
    if (!list.length) return null;
    const w = 1280, h = Math.round(w / aspect);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const c = this.ctx;
    c.clearRect(0, 0, w, h);
    for (const f of [...list].sort((a, b) => b.dist - a.dist)) {
      const p = project(f.az, f.dist, yaw, w, h);
      if (!p) continue;
      c.save();
      c.translate(p.x, p.foot);
      c.scale(p.pxPerM, p.pxPerM);
      if (f.kind === 'walker') c.scale(...BUILD[f.gait ?? 'boots']);
      if (f.kind === 'walker') walker(c, now, f.glow, f.hit ?? 0); else bellBuoy(c, now, f.glow);
      c.restore();
    }
    return this.canvas;
  }
}

/** One storm walker, 2.1 m tall, feet at 0,0, in metres: a tall hooded coat, long legs, and a single lamp where the face should be. */
function walker(c: CanvasRenderingContext2D, now: number, glow: number, hit: number) {
  const s = Math.sin(now / 135), bob = Math.abs(Math.cos(now / 135)) * 0.03, sway = s * 0.018;
  const sh = c.createRadialGradient(0, 0, 0.05, 0, 0, 0.9);
  sh.addColorStop(0, `rgba(255,176,84,${0.3 * glow})`); sh.addColorStop(1, 'rgba(255,176,84,0)');
  c.save(); c.scale(1, 0.22); c.fillStyle = sh; c.beginPath(); c.arc(0, 0, 0.9, 0, 7); c.fill(); c.restore();
  if (hit > 0) c.globalAlpha = Math.max(0, 1 - hit);
  c.translate(0, -bob);
  c.lineCap = 'round'; c.lineJoin = 'round';
  // legs: knee, shin and boot, one forward as the other pushes off
  for (const k of [-1, 1]) {
    const f = s * k, knee = 0.085 * k + f * 0.05, foot = 0.095 * k + f * 0.1, lift = Math.max(0, f) * 0.1;
    c.strokeStyle = '#060A13'; c.lineWidth = 0.1; c.beginPath(); c.moveTo(0.07 * k, -1.02); c.lineTo(knee, -0.55 - lift * 0.5); c.lineTo(foot, -0.09 - lift); c.stroke();
    c.fillStyle = '#0B1322'; c.beginPath(); c.moveTo(foot - 0.06, -0.2 - lift); c.lineTo(foot + 0.06, -0.2 - lift); c.lineTo(foot + 0.075 + 0.05 * k, -lift); c.lineTo(foot - 0.075 + 0.05 * k, -lift); c.closePath(); c.fill();
  }
  // long coat, open at the front, with a torn hem that swings
  const coat = c.createLinearGradient(-0.3, 0, 0.32, 0);
  coat.addColorStop(0, '#080F1C'); coat.addColorStop(0.5, '#111E33'); coat.addColorStop(0.84, '#24415E'); coat.addColorStop(1, '#8AD0F0');
  const hem = (x: number, y: number) => c.lineTo(x + sway * 2, y);
  c.fillStyle = coat; c.beginPath(); c.moveTo(-0.13, -1.74);
  c.bezierCurveTo(-0.27, -1.7, -0.3, -1.56, -0.27, -1.36); c.bezierCurveTo(-0.21, -1.16, -0.23, -0.95, -0.31, -0.6);
  hem(-0.33, -0.5); hem(-0.22, -0.58); hem(-0.15, -0.47); hem(-0.05, -0.6); c.lineTo(0, -1.08); hem(0.06, -0.57); hem(0.14, -0.46); hem(0.21, -0.57); hem(0.34, -0.48);
  c.bezierCurveTo(0.24, -0.95, 0.21, -1.16, 0.27, -1.36); c.bezierCurveTo(0.3, -1.56, 0.27, -1.7, 0.13, -1.74); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(150,215,245,0.16)'; c.lineWidth = 0.012; c.beginPath(); c.moveTo(0, -1.6); c.lineTo(0, -1.08); c.stroke();
  // belt light
  c.fillStyle = `rgba(255,190,104,${0.75 * glow})`; c.fillRect(-0.035, -1.21, 0.07, 0.03);
  // arms
  for (const k of [-1, 1]) {
    c.strokeStyle = k > 0 ? '#1B3049' : '#0A1322'; c.lineWidth = 0.09;
    c.beginPath(); c.moveTo(0.23 * k, -1.6); c.quadraticCurveTo(0.35 * k, -1.32, 0.29 * k - s * k * 0.08, -1.0); c.stroke();
  }
  // shoulders and pointed hood
  const hood = c.createLinearGradient(-0.2, 0, 0.21, 0);
  hood.addColorStop(0, '#0A1220'); hood.addColorStop(0.62, '#182A43'); hood.addColorStop(1, '#A2E0F9');
  c.fillStyle = hood; c.beginPath(); c.moveTo(-0.3, -1.52);
  c.bezierCurveTo(-0.27, -1.68, -0.19, -1.72, -0.175, -1.84); c.bezierCurveTo(-0.17, -2.03, -0.06, -2.15, 0.035, -2.17); c.bezierCurveTo(0.14, -2.07, 0.185, -1.98, 0.18, -1.84);
  c.bezierCurveTo(0.19, -1.72, 0.27, -1.68, 0.3, -1.52); c.quadraticCurveTo(0, -1.62, -0.3, -1.52); c.fill();
  c.fillStyle = '#02040A'; c.beginPath(); c.moveTo(0, -1.66); c.bezierCurveTo(-0.13, -1.7, -0.14, -1.98, 0, -2.04); c.bezierCurveTo(0.14, -1.98, 0.13, -1.7, 0, -1.66); c.fill();
  // the lamp
  const g = c.createRadialGradient(0, -1.86, 0.008, 0, -1.86, 0.5);
  g.addColorStop(0, `rgba(255,220,150,${0.95 * glow})`); g.addColorStop(0.12, `rgba(255,170,70,${0.5 * glow})`); g.addColorStop(1, 'rgba(255,150,40,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, -1.86, 0.5, 0, 7); c.fill();
  c.fillStyle = `rgba(255,246,220,${0.5 + 0.5 * glow})`; c.beginPath(); c.ellipse(0, -1.86, 0.085, 0.028, 0, 0, 7); c.fill();
}

/** The decoy: a bell on a swinging frame. */
function bellBuoy(c: CanvasRenderingContext2D, now: number, glow: number) {
  const a = Math.sin(now / 420) * 0.2;
  c.strokeStyle = '#16263C'; c.lineWidth = 0.06; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-0.36, 0); c.lineTo(0, -1.35); c.lineTo(0.36, 0); c.moveTo(-0.2, -0.6); c.lineTo(0.2, -0.6); c.stroke();
  c.translate(0, -1.3); c.rotate(a);
  const b = c.createLinearGradient(-0.2, 0, 0.2, 0);
  b.addColorStop(0, '#20566B'); b.addColorStop(0.65, '#59C9DB'); b.addColorStop(1, '#D8FBFF');
  c.fillStyle = b; c.globalAlpha = 0.55 + 0.45 * glow;
  c.beginPath(); c.moveTo(-0.05, 0.02); c.bezierCurveTo(-0.2, 0.08, -0.14, 0.3, -0.25, 0.42); c.lineTo(0.25, 0.42); c.bezierCurveTo(0.14, 0.3, 0.2, 0.08, 0.05, 0.02); c.closePath(); c.fill();
  c.beginPath(); c.arc(0, 0.46, 0.055, 0, 7); c.fill();
}
