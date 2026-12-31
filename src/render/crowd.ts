import { H, W } from '../config';
import type { BoardSource } from '../booth/board-source';
import type { LiveState, ScoreEntry } from '../booth/types';
import { clamp, smooth } from '../core/math';
import { clockCall } from '../core/scoring';
import { frontArc, hearingMap, mapKey, polar } from './hearing-map';
import { ROUND_TEXT, wordmark } from './screens';
import { C, fitText, fmt, panel, roundRect, text } from './ui';

const CX = 676, CY = 930, R = 566, RANGE = 15;
const rad = (d: number) => ((d - 90) * Math.PI) / 180;
const STALE_MS = 4000;
/** A light walker is a small dot, a heavy one a big dot. */
const DOT = { boots: 19, light: 13, heavy: 27 } as const;

/**
 * The big screen facing the crowd: everything the player cannot see. Works with no player window open too
 * (then it shows the leaderboard and an invitation), so it can be switched on first thing in the morning.
 */
export class CrowdScreen {
  private heard = new Map<number, { sounds: number; at: number }>();
  private shotSeen = 0;
  private shotAt = -1e9;
  private cardAt = 0;
  private hadCard = false;
  private aim = 0;

  constructor(private board: BoardSource) {}

  draw(ctx: CanvasRenderingContext2D, state: LiveState | null, now: number, wall: number) {
    const live = state && wall - state.at < STALE_MS ? state : null;
    this.backdrop(ctx, now);
    wordmark(ctx, 64, 92, 48);
    const playing = !!live && (live.phase === 'check' || live.phase === 'intro' || live.phase === 'play');
    if (live?.card) { if (!this.hadCard) this.cardAt = now; this.hadCard = true; this.card(ctx, live, now); }
    else { this.hadCard = false; if (playing) this.radar(ctx, live, now); else this.invite(ctx, now); }
    this.side(ctx, live, playing);
  }

  private backdrop(ctx: CanvasRenderingContext2D, now: number) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#060B18'); g.addColorStop(1, '#0B1A33');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const m = ctx.createRadialGradient(CX, CY, 60, CX, CY, 900);
    m.addColorStop(0, `rgba(90,209,255,${0.13 + Math.sin(now / 1900) * 0.02})`); m.addColorStop(1, 'rgba(90,209,255,0)');
    ctx.fillStyle = m; ctx.fillRect(0, 0, W, H);
  }

  private player(ctx: CanvasRenderingContext2D, aim: number) {
    ctx.save();
    const g = ctx.createRadialGradient(CX, CY, 20, CX, CY, R);
    g.addColorStop(0, 'rgba(90,209,255,0.42)'); g.addColorStop(1, 'rgba(90,209,255,0.02)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(CX, CY); ctx.arc(CX, CY, R, rad(aim - 9), rad(aim + 9)); ctx.closePath(); ctx.fill();
    const [x, y] = polar(CX, CY, R, aim);
    ctx.strokeStyle = C.cyan; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(x, y); ctx.stroke();
    // the player, from above: head and headset
    ctx.translate(CX, CY); ctx.rotate((aim * Math.PI) / 180);
    ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.fill();
    ctx.strokeStyle = C.cyan; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 33, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = C.cyan; for (const k of [-1, 1]) { roundRect(ctx, k * 33 - 8, -12, 16, 28, 7); ctx.fill(); }
    ctx.restore();
  }

  private radar(ctx: CanvasRenderingContext2D, s: LiveState, now: number) {
    this.aim += (s.aim - this.aim) * 0.45;
    text(ctx, s.phase === 'check' ? 'Practice' : ROUND_TEXT[s.round].title, CX, 176, 72, { align: 'center', weight: 800 });
    text(ctx, s.mode === 'duo' ? 'Caller: shout the hour. “2 o’clock!”' : s.phase === 'check' ? 'Learning what to listen for' : s.phase === 'intro' ? ROUND_TEXT[s.round].line.replace('shoot', 'click').replace('Shoot', 'Click') : 'The player sees only fog. You can see everything.', CX, 232, 34, { align: 'center', weight: 600, color: s.mode === 'duo' ? C.amber : C.dim });
    frontArc(ctx, CX, CY, R, 40, [1 / 3, 2 / 3, 1]);
    if (s.shot && s.shot.id !== this.shotSeen) { this.shotSeen = s.shot.id; this.shotAt = now; }
    this.player(ctx, this.aim);
    for (const id of this.heard.keys()) if (!s.sources.some((x) => x.id === id)) this.heard.delete(id);
    for (const q of s.sources) {
      let h = this.heard.get(q.id);
      if (!h) this.heard.set(q.id, h = { sounds: 0, at: -1e9 });
      if (q.sounds !== h.sounds) { h.sounds = q.sounds; h.at = now; }
      const [x, y] = polar(CX, CY, (clamp(q.dist, 0, RANGE) / RANGE) * R, q.az), age = (now - h.at) / 700;
      const bell = q.kind === 'bell', col = bell ? '110,240,192' : '255,180,84';
      if (age < 1) for (const k of [0, 0.28]) { const a = age - k; if (a <= 0) continue; ctx.strokeStyle = `rgba(${col},${0.75 * (1 - a)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 18 + a * 78, 0, 7); ctx.stroke(); }
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = `rgb(${col})`;
      if (bell) { ctx.beginPath(); ctx.moveTo(-6, -20); ctx.bezierCurveTo(-20, -12, -12, 6, -22, 16); ctx.lineTo(22, 16); ctx.bezierCurveTo(12, 6, 20, -12, 6, -20); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 21, 6, 0, 7); ctx.fill(); }
      else { ctx.shadowColor = 'rgba(255,180,84,0.8)'; ctx.shadowBlur = 24; ctx.beginPath(); ctx.arc(0, 0, DOT[q.gait], 0, 7); ctx.fill(); }
      ctx.restore();
      if (s.mode === 'duo' && !bell) text(ctx, clockCall(q.az), x, y - 44, 44, { align: 'center', weight: 800, color: C.amber, shadow: true });
      else if (bell) text(ctx, 'bell', x, y + 60, 26, { align: 'center', weight: 600, color: C.mint });
    }
    const sa = (now - this.shotAt) / 1700;
    if (s.shot && sa < 1) {
      const a = 1 - smooth((sa - 0.7) / 0.3), [x, y] = polar(CX, CY, R, s.shot.aim);
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = s.shot.good ? C.mint : C.coral; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
      text(ctx, s.shot.label, CX, 1046, 92, { align: 'center', weight: 800, color: s.shot.good ? C.mint : C.coral, alpha: a, shadow: true });
    }
  }

  private invite(ctx: CanvasRenderingContext2D, now: number) {
    this.aim = Math.sin(now / 2600) * 55;
    frontArc(ctx, CX, CY, R, 40, [1 / 3, 2 / 3, 1]);
    this.player(ctx, this.aim);
    for (let i = 0; i < 3; i++) {
      const cycle = 7000, t = ((now + i * 2400) % cycle) / cycle, n = Math.floor((now + i * 2400) / cycle);
      const az = Math.sin(n * 12.9 + i * 4.1) * 66, dist = 14 - t * 11, [x, y] = polar(CX, CY, (dist / RANGE) * R, az), age = ((now + i * 130) % 430) / 430, a = Math.min(1, t * 6, (1 - t) * 6);
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = `rgba(255,180,84,${0.6 * (1 - age)})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 16 + age * 54, 0, 7); ctx.stroke();
      ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill(); ctx.restore();
    }
    text(ctx, 'Could you find them', CX, 170, 74, { align: 'center', weight: 800 });
    text(ctx, 'with your eyes shut?', CX, 250, 74, { align: 'center', weight: 800, color: C.amber });
  }

  private card(ctx: CanvasRenderingContext2D, s: LiveState, now: number) {
    const c = s.card!;
    text(ctx, 'Average miss', CX, 150, 38, { align: 'center', weight: 600, color: C.dim });
    text(ctx, `${c.avgError.toFixed(1)}°`, CX, 304, 170, { align: 'center', weight: 800 });
    text(ctx, `${c.tier}   ${fmt(c.score)}`, CX, 376, 50, { align: 'center', weight: 800, color: C.amber });
    hearingMap(ctx, CX, 950, 430, c.shots, smooth((now - this.cardAt) / 2200));
    mapKey(ctx, CX, 1036, 'Player');
  }

  private side(ctx: CanvasRenderingContext2D, live: LiveState | null, playing: boolean) {
    const x = 1370, w = 486;
    let y = 56;
    if (playing && live) {
      panel(ctx, x, y, w, 180, 26);
      text(ctx, 'Playing now', x + 34, y + 54, 30, { weight: 600, color: C.cyan });
      text(ctx, fmt(live.score), x + 34, y + 142, 88, { weight: 800 });
      if (live.left !== null) text(ctx, String(Math.ceil(live.left)), x + w - 34, y + 142, 88, { weight: 800, align: 'right', color: live.left <= 5 ? C.coral : C.white });
      y += 206;
    }
    const duo = this.board.today(3, 'duo'), rowsMax = playing ? 7 : 9, solo = this.board.today(duo.length ? rowsMax - 2 : rowsMax, 'solo');
    const listH = H - 56 - y - (duo.length ? 110 + duo.length * 58 : 0);
    panel(ctx, x, y, w, listH, 26);
    text(ctx, 'Best ears today', x + 34, y + 60, 38, { weight: 800 });
    if (!solo.length) { text(ctx, 'Nobody yet.', x + 34, y + 140, 34, { weight: 600, color: C.dim }); text(ctx, 'The first score takes the top spot.', x + 34, y + 184, 26, { weight: 600, color: C.dim }); }
    solo.forEach((e, i) => this.row(ctx, e, i, x, y + 128 + i * 76, w));
    if (duo.length) {
      const dy = y + listH + 22, dh = H - 56 - dy;
      panel(ctx, x, dy, w, dh, 26);
      text(ctx, 'With a caller', x + 34, dy + 48, 30, { weight: 800, color: C.amber });
      duo.forEach((e, i) => { fitText(ctx, e.name, x + 34, dy + 102 + i * 56, 36, 270, { weight: 800 }); text(ctx, fmt(e.score), x + w - 34, dy + 102 + i * 56, 36, { weight: 700, align: 'right' }); });
    }
  }
  private row(ctx: CanvasRenderingContext2D, e: ScoreEntry, i: number, x: number, y: number, w: number) {
    if (i === 0) { ctx.fillStyle = 'rgba(255,180,84,0.14)'; roundRect(ctx, x + 14, y - 54, w - 28, 82, 14); ctx.fill(); }
    text(ctx, String(i + 1), x + 34, y, 34, { weight: 700, color: i === 0 ? C.amber : C.dim });
    fitText(ctx, e.name, x + 84, y - 12, 42, 224, { weight: 800, color: i === 0 ? C.amber : C.white });
    text(ctx, `misses by ${e.avgError.toFixed(1)}°`, x + 84, y + 16, 24, { weight: 600, color: C.cyan });
    text(ctx, fmt(e.score), x + w - 34, y, 42, { weight: 800, align: 'right' });
  }
}
