import { CHECK, FILTER, H, SURVIVE, TIMING, W } from '../config';
import type { BoardSource } from '../booth/board-source';
import { coachTip } from '../core/coach';
import { clamp, smooth } from '../core/math';
import { MAX_NAME } from '../core/names';
import { PREVIEW_AZ, PREVIEW_DIST, ShotRound, SurviveRound, type RoundKind, type Shot } from '../core/rounds';
import { nextTier } from '../core/scoring';
import type { Session } from '../core/session';
import { hearingMap, mapKey } from './hearing-map';
import { aimIcon, clickIcon, headphonesIcon, moveIcon, type Input } from './icons';
import { HALF_FOV, project } from './storm';
import { button, C, fitText, fmt, font, panel, roundRect, text, wrapText, type Hits } from './ui';

export interface Frame { ctx: CanvasRenderingContext2D; now: number; session: Session; hits: Hits; board: BoardSource; yaw: number; soundOn: boolean; pops: Pop[]; input: Input }
export type { Input };
const TURN: Record<Input, string> = { mouse: 'Move the mouse', touch: 'Drag', keys: 'Hold an arrow key' };
const SHOOT: Record<Input, string> = { mouse: 'click', touch: 'tap', keys: 'press space' };
const capital = (w: string) => w[0].toUpperCase() + w.slice(1);
/** A short message floating over a spot in the world, e.g. "+430" where a walker was stopped. */
export interface Pop { az: number; dist: number; label: string; color: string; at: number }

/** `line` is what to do, `more` is the one thing that helps. */
export const ROUND_TEXT: Record<RoundKind, { title: string; line: string; more: string }> = {
  locate: { title: 'Find them', line: 'One at a time. Turn to the footsteps and shoot.', more: 'Keep your eyes open: lightning shows how close you were.' },
  filter: { title: 'Ignore the bell', line: 'Now a bell rings too. Shoot only at the footsteps.', more: '' },
  survive: { title: 'They’re coming', line: 'Turn and shoot before they reach you.', more: 'Each one walks differently. Louder and faster means closer.' },
};
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export function shotWord(s: Shot): string {
  if (s.timedOut) return 'Too slow';
  const e = Math.abs(s.error);
  return s.fooled ? 'That was the bell' : e <= 3 ? 'Dead on' : e <= 8 ? 'Sharp' : e <= 16 ? 'Close' : e <= 32 ? 'Wide' : 'Way off';
}

function scrim(ctx: CanvasRenderingContext2D, a: number) { ctx.fillStyle = `rgba(4,8,20,${a})`; ctx.fillRect(0, 0, W, H); }

export function wordmark(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, align: CanvasTextAlign = 'left') {
  text(ctx, 'EARSHOT', x, y, px, { weight: 800, align, spacing: px * 0.08, shadow: true });
}

/** Which way the player faces, marked with the clock hours teammates call out. */
function compass(ctx: CanvasRenderingContext2D, yaw: number) {
  const y = 72, half = 430;
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - half, 20, half * 2, 110); ctx.clip();
  for (let a = -90; a <= 90; a += 5) {
    const x = W / 2 + ((a - yaw) / HALF_FOV) * half;
    if (Math.abs(x - W / 2) > half + 40) continue;
    const major = a % 30 === 0, fade = clamp(1.25 - Math.abs(x - W / 2) / half, 0, 1);
    ctx.globalAlpha = fade * (major ? 1 : 0.45);
    ctx.fillStyle = C.white; ctx.fillRect(x - 1.5, y, 3, major ? 24 : 12);
    if (major) text(ctx, String(((a / 30 + 12 - 1) % 12) + 1), x, y - 12, 34, { align: 'center', weight: 800, shadow: true });
  }
  ctx.restore();
  ctx.fillStyle = C.cyan; ctx.beginPath(); ctx.moveTo(W / 2, y + 30); ctx.lineTo(W / 2 - 11, y + 48); ctx.lineTo(W / 2 + 11, y + 48); ctx.fill();
}

function reticle(ctx: CanvasRenderingContext2D, x: number, left: number | null, ready = true) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,12,40,0.6)'; ctx.shadowBlur = 10;
  ctx.strokeStyle = ready ? C.white : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, H / 2, 40, 0, 7); ctx.stroke();
  ctx.fillStyle = ready ? C.cyan : 'rgba(90,209,255,0.35)'; ctx.beginPath(); ctx.arc(x, H / 2, 7, 0, 7); ctx.fill();
  for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + k * 52, H / 2); ctx.lineTo(x + k * 76, H / 2); ctx.stroke(); }
  if (left !== null) { ctx.strokeStyle = left < 0.3 ? C.coral : C.cyan; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, H / 2, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke(); }
  ctx.restore();
}

/** The gap between where you point and where the walker is. */
function gapLine(ctx: CanvasRenderingContext2D, from: number, to: number) {
  const y = H / 2;
  ctx.save();
  ctx.lineWidth = 6; ctx.strokeStyle = C.amber; ctx.setLineDash([14, 10]);
  ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(to, y); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(to, y - 24); ctx.lineTo(to, y + 24); ctx.stroke();
  ctx.restore();
}

/** What to do, or how it went: always in the same place, above the action. */
function message(ctx: CanvasRenderingContext2D, word: string, detail: string, color: string = C.white) {
  ctx.save(); ctx.font = font(72, 800); let w = ctx.measureText(word).width; ctx.font = font(36, 600); w = Math.max(560, w, ctx.measureText(detail).width) + 110; ctx.restore();
  panel(ctx, W / 2 - w / 2, 176, w, 168, 30, 'rgba(4,8,20,0.72)');
  text(ctx, word, W / 2, 256, 72, { align: 'center', weight: 800, color });
  text(ctx, detail, W / 2, 314, 36, { align: 'center', weight: 600, color: C.white });
}

/** How loud a sound is in each ear. Equal means straight ahead. Only shown while the walker is in plain sight. */
function earMeter(ctx: CanvasRenderingContext2D, rel: number) {
  const y = 930, n = 8, even = Math.abs(rel) <= CHECK.meetDeg, lean = Math.sin((rel * Math.PI) / 180);
  panel(ctx, W / 2 - 480, y - 62, 960, 170, 30, 'rgba(4,8,20,0.72)');
  for (const k of [-1, 1]) {
    const level = Math.round(n * clamp(0.62 + 0.75 * lean * k, 0.12, 1));
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i < level ? (even ? C.mint : C.amber) : C.faint;
      roundRect(ctx, W / 2 + (k > 0 ? 14 + i * 32 : -14 - i * 32 - 24), y - 26, 24, 46, 6); ctx.fill();
    }
    text(ctx, k < 0 ? 'Left ear' : 'Right ear', W / 2 + k * 290, y + 9, 34, { align: k < 0 ? 'right' : 'left', weight: 700 });
  }
  text(ctx, even ? 'The same in both ears: straight ahead' : 'Louder on one side: turn that way', W / 2, y + 76, 34, { align: 'center', weight: 600, color: even ? C.mint : C.white });
}

/** The answer, drawn over the lit-up scene: your mark, the walker, and the gap in degrees. */
function answer(f: Frame, aim: number, az: number, word: string, detail: string, good: number) {
  const { ctx, yaw } = f;
  const at = (a: number) => project(a, 6, yaw, W, H)?.x ?? (a < yaw ? -80 : W + 80);
  gapLine(ctx, at(aim), at(az));
  reticle(ctx, at(aim), null);
  const color = good > 0.85 ? C.mint : good > 0.4 ? C.white : C.coral;
  message(ctx, word, detail, color);
}

function pips(ctx: CanvasRenderingContext2D, step: number, steps: number) {
  for (let i = 0; i < steps; i++) {
    ctx.save(); ctx.globalAlpha = i < step ? 1 : i === step ? 0.9 : 0.28; ctx.fillStyle = i < step ? C.cyan : C.white;
    roundRect(ctx, 64 + i * 46, 108, 36, 8, 4); ctx.fill(); ctx.restore();
  }
}

function topBar(f: Frame, title: string, step: number, steps: number) {
  const { ctx, session: s } = f;
  text(ctx, title, 64, 84, 40, { weight: 800, shadow: true });
  pips(ctx, step, steps);
  text(ctx, fmt(s.score), W - 64, 92, 60, { align: 'right', weight: 800, shadow: true });
  if (s.mode === 'duo') text(ctx, 'With a caller', W - 64, 134, 28, { align: 'right', weight: 600, color: C.amber, shadow: true });
}

function caption(ctx: CanvasRenderingContext2D, s: string, y = H - 84, px = 40, color: string = C.white) {
  ctx.save(); ctx.font = font(px, 600); const w = ctx.measureText(s).width + 110; ctx.restore();
  panel(ctx, W / 2 - w / 2, y - px * 1.18, w, px * 1.75, px * 0.88, 'rgba(4,8,20,0.58)');
  text(ctx, s, W / 2, y, px, { align: 'center', weight: 600, color });
}

/** What to have ready, as three small moving pictures. */
function needs(ctx: CanvasRenderingContext2D, now: number) {
  const cells: [typeof aimIcon, string, string][] = [
    [headphonesIcon, 'Headphones on', 'Speakers won’t work'],
    [moveIcon, 'Use a mouse', 'Trackpads are harder'],
    [aimIcon, 'Turn, then click', 'Point at the footsteps'],
  ];
  const w = 440, x0 = W / 2 - w * 1.5 - 20;
  cells.forEach(([icon, a, b], i) => {
    const x = x0 + i * (w + 20);
    panel(ctx, x, 496, w, 140, 26, 'rgba(4,8,20,0.62)');
    icon(ctx, x + 74, 566, 78, now);
    text(ctx, a, x + 142, 560, 35, { weight: 800 });
    text(ctx, b, x + 142, 600, 26, { weight: 600, color: C.dim });
  });
}

export function drawAttract(f: Frame) {
  const { ctx, now, hits, board } = f;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(4,8,20,0.42)'); g.addColorStop(0.55, 'rgba(4,8,20,0.08)'); g.addColorStop(1, 'rgba(4,8,20,0.66)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  wordmark(ctx, W / 2, 330, 196, 'center');
  text(ctx, 'The crowd can see. You can only hear.', W / 2, 424, 58, { align: 'center', weight: 600, shadow: true });
  needs(ctx, now);
  const pulse = 1 + Math.sin(now / 420) * 0.012;
  ctx.save(); ctx.translate(W / 2, 742); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -742);
  button(ctx, hits, 'solo', 'Click to play', W / 2 - 360, 682, 720, 120, { primary: true, px: 50 });
  ctx.restore();
  button(ctx, hits, 'skip', 'Played before? Skip the practice', W / 2 - 630, 832, 610, 76, { px: 29 });
  button(ctx, hits, 'duo', 'Too loud here? Play with a friend calling', W / 2 + 20, 832, 610, 76, { px: 29 });
  const top = board.today(1, 'solo')[0], ears = board.bestEarsToday();
  const line = top ? `Today’s best: ${top.name}  ${fmt(top.score)}${ears ? `     Sharpest ears: ${ears.name}  ${ears.avgError.toFixed(1)}°` : ''}` : 'Nobody has played today. Set the first score.';
  text(ctx, line, W / 2, 1000, 34, { align: 'center', weight: 600, color: C.dim });
}

/** The picture of a click, right under the crosshair: the moment to do it is now. */
function clickNow(f: Frame) { clickIcon(f.ctx, f.input, W / 2, H / 2 + 172, 130, f.now); }

export function drawCheck(f: Frame) {
  const { ctx, session: s, now } = f, c = s.check;
  if (!c) return;
  const shoot = SHOOT[f.input], turn = TURN[f.input];
  compass(ctx, f.yaw);
  text(ctx, 'Practice', 64, 84, 40, { weight: 800, shadow: true });
  pips(ctx, c.step - 1, 3);
  text(ctx, 'No points yet', W - 64, 84, 34, { align: 'right', weight: 600, color: C.dim, shadow: true });
  if (c.phase === 'meet' || c.phase === 'guide') {
    // step one: the walker is in plain sight. Step two: the fog hides it, and the meter is the only help on screen.
    const seen = c.phase === 'meet', rel = c.sources[0].az - f.yaw, facing = Math.abs(rel) <= CHECK.meetDeg, early = now - c.earlyAt < 1500;
    if (seen) gapLine(ctx, W / 2, project(c.sources[0].az, 6, f.yaw, W, H)?.x ?? (rel < 0 ? -80 : W + 80));
    reticle(ctx, W / 2, null);
    if (facing) { message(ctx, `Now ${shoot}`, seen ? 'You’re facing them' : 'The same in both ears: they’re straight ahead', C.mint); clickNow(f); }
    else if (early) message(ctx, 'Not yet', seen ? `Put them in the middle, then ${shoot}` : `Turn until both ears are the same, then ${shoot}`, C.coral);
    else message(ctx, seen ? 'Hear the footsteps?' : 'Where are they now?', seen ? `${turn} to put them in the middle` : `${turn} toward the louder ear`);
    earMeter(ctx, rel);
    return;
  }
  if (c.phase === 'fog') {
    return c.step === 2 ? message(ctx, 'That’s it', 'Now the fog hides them. Your eyes can’t help, only your ears.', C.mint)
      : message(ctx, 'Welcome back', 'One quick check: find the footsteps by ear.', C.mint);
  }
  if (c.phase === 'listen') {
    reticle(ctx, W / 2, null);
    message(ctx, c.tries ? 'Try again' : 'Now by ear alone', `Turn until both ears sound the same, then ${shoot}`);
    caption(ctx, now - c.phaseAt > 9000 ? 'Hear nothing? Check the headphones are plugged in and the sound is on' : 'Too quiet? Turn your volume up now. This is as faint as they get.');
    return;
  }
  const l = c.last!;
  const [word, detail] = l.result === 'guided' ? ['Got it', 'Once more, without the meter. This one is far away.'] : l.result === 'pass' ? ['Got it', `That’s the whole game: listen, turn, ${shoot}`]
    : l.result === 'flipped' ? ['Headset is on backwards', 'No problem, we swapped it for you']
      : l.result === 'retry' ? ['Other side', 'Turn until it sounds the same in both ears'] : ['Let’s play', 'Turn until it sounds the same in both ears'];
  answer(f, l.aim, l.az, word, detail, l.result === 'pass' || l.result === 'flipped' || l.result === 'guided' ? 1 : 0.5);
}

/** A round card. It says what to do and plays what is coming, and stays until the player clicks. */
export function drawIntro(f: Frame) {
  const { ctx, session: s, now } = f, age = now - s.phaseAt, t = ROUND_TEXT[s.kind], p = s.preview, shoot = SHOOT[f.input];
  ctx.save(); ctx.globalAlpha = smooth(age / 400);
  scrim(ctx, p ? 0.12 : 0.34);
  const y = p ? 112 : 330; // a preview needs the middle of the picture
  text(ctx, `Round ${s.roundIndex + 1} of 3`, W / 2, y, 38, { align: 'center', weight: 700, color: C.cyan, shadow: true });
  text(ctx, t.title, W / 2, y + 126, 132, { align: 'center', weight: 800, shadow: true });
  const duo = s.mode === 'duo' && s.kind === 'locate';
  text(ctx, (duo ? 'Your caller can see them. Turn to the hour they shout, then shoot.' : t.line).replace('shoot', shoot).replace('Shoot', capital(shoot)), W / 2, y + 208, 48, { align: 'center', weight: 700, shadow: true });
  if (t.more) text(ctx, t.more, W / 2, y + 268, 38, { align: 'center', weight: 600, color: C.dim, shadow: true });
  if (p && s.kind === 'filter') {
    const on = p.active(now).kind;
    for (const [kind, az, tall, label, color] of [['bell', -PREVIEW_AZ, 1.45, 'Bell: ignore it', C.mint], ['walker', PREVIEW_AZ, 2.25, `Footsteps: ${shoot}`, C.amber]] as const) {
      const q = project(az, PREVIEW_DIST, f.yaw, W, H);
      if (q) text(ctx, label, q.x, q.foot - q.pxPerM * tall - 20, 44, { align: 'center', weight: 800, color, alpha: on === kind ? 1 : 0.45, shadow: true });
    }
  }
  if (age > TIMING.cardMinMs) {
    const label = `${capital(shoot)} when you’re ready`;
    ctx.save(); ctx.globalAlpha *= smooth((age - TIMING.cardMinMs) / 300);
    panel(ctx, W / 2 - 330, 932, 660, 104, 52, 'rgba(4,8,20,0.72)');
    clickIcon(ctx, f.input, W / 2 - 258, 984, 66, now);
    text(ctx, label, W / 2 + 44, 998, 42, { align: 'center', weight: 700 });
    ctx.restore();
  }
  ctx.restore();
}

/** The mouse was let go mid-run: nothing moves until the player is back. */
export function drawPaused(f: Frame) {
  const { ctx } = f;
  scrim(ctx, 0.72);
  text(ctx, 'Paused', W / 2, 470, 150, { align: 'center', weight: 800 });
  clickIcon(ctx, 'mouse', W / 2, 620, 130, performance.now());
  text(ctx, 'Click to carry on', W / 2, 770, 54, { align: 'center', weight: 700 });
}

/** One line of help while listening. It never says where anyone is, only what to do. */
function playHint(f: Frame, r: ShotRound): string {
  const shoot = SHOOT[f.input], twoBells = r.kind === 'filter' && FILTER.bells[r.trial] > 1;
  if (r.phase === 'gap') return twoBells ? 'Two bells this time. Ignore both.' : '';
  if (r.timeLeft(f.now) < 0.4) return `${capital(shoot)} where you think they are`;
  if (r.trial > 0 && !r.shots[r.trial - 1].timedOut) return twoBells ? 'Two bells this time. Ignore both.' : '';
  if (f.session.mode === 'duo') return `Turn to the hour your caller shouts, then ${shoot}`;
  return r.kind === 'filter' ? `Only footsteps count. Turn to them, then ${shoot}` : `Turn until both ears sound the same, then ${shoot}`;
}

export function drawPlay(f: Frame) {
  const { ctx, session: s, now } = f, r = s.round;
  if (!r) return;
  compass(ctx, f.yaw);
  if (r instanceof ShotRound) {
    topBar(f, ROUND_TEXT[r.kind].title, r.trial, r.trials);
    if (r.phase === 'reveal' && r.last) {
      const e = Math.round(Math.abs(r.last.error));
      answer(f, r.last.aim, r.last.az, shotWord(r.last), r.last.timedOut ? `You didn’t ${SHOOT[f.input]} in time. It was right there.` : `${e}° off   +${fmt(r.last.points)}`, r.last.timedOut || r.last.fooled ? 0 : clamp(1 - e / 40, 0, 1) ** 1.2);
    } else {
      reticle(ctx, W / 2, r.phase === 'listen' ? r.timeLeft(now) : null, r.phase === 'listen');
      const hint = playHint(f, r);
      if (hint) caption(ctx, hint, undefined, undefined, hint.startsWith(capital(SHOOT[f.input])) ? C.amber : C.white);
    }
  } else if (r instanceof SurviveRound) {
    topBar(f, ROUND_TEXT.survive.title, r.hits + r.tags, SURVIVE.walkers);
    reticle(ctx, W / 2, null, r.ready(now));
    if (r.hits === 0 && r.sources.length) caption(ctx, `Someone is coming. Turn to them and ${SHOOT[f.input]}.`, H - 190);
    const left = Math.ceil(r.timeLeftMs(now) / 1000);
    text(ctx, String(left), W / 2, H - 76, 72, { align: 'center', weight: 800, shadow: true, color: left <= 5 ? C.coral : C.white });
  }
  for (const p of f.pops) {
    const age = (now - p.at) / 1100; if (age > 1) continue;
    const q = project(p.az, Math.max(2.4, p.dist), f.yaw, W, H); if (!q) continue;
    text(ctx, p.label, q.x, clamp(q.foot - q.pxPerM * 2.3, 240, 760) - age * 60, 64, { align: 'center', weight: 800, color: p.color, alpha: 1 - smooth(age), shadow: true });
  }
}

export function drawResults(f: Frame) {
  const { ctx, session: s, now, board } = f, r = s.result;
  if (!r) return;
  const age = now - s.phaseAt;
  scrim(ctx, 0.74 * smooth(age / 400));
  const h = r.hearing, pv = board.preview(r.total, r.mode);
  // the one number people repeat to their friends
  text(ctx, 'Your ears miss by', 110, 190, 40, { weight: 600, color: C.dim });
  text(ctx, `${(h.avgError * smooth(age / 900)).toFixed(1)}°`, 98, 392, 226, { weight: 800, spacing: -6 });
  text(ctx, r.tier, 110, 486, 62, { weight: 800, color: C.amber });
  const nt = nextTier(r.total);
  text(ctx, nt ? `${fmt(nt.min - r.total)} points to ${nt.name}` : 'The highest rank there is', 110, 534, 30, { weight: 600, color: C.dim });
  text(ctx, fmt(r.total), 110, 676, 92, { weight: 800 });
  text(ctx, pv.of ? `${ordinal(pv.rank)} of ${pv.of + 1} today` : 'First score of the day', 110, 726, 34, { weight: 600, color: C.cyan });
  const rows: [string, string][] = [['Find them', `+${fmt(r.points.locate)}`], ['Ignore the bell', `+${fmt(r.points.filter)}`], [`Stopped ${r.survive.hits} of ${r.survive.hits + r.survive.tags}`, `${r.points.survive < 0 ? '−' : '+'}${fmt(Math.abs(r.points.survive))}`]];
  rows.forEach(([a, b], i) => { text(ctx, a, 110, 826 + i * 50, 32, { weight: 600, color: C.dim }); text(ctx, b, 560, 826 + i * 50, 32, { weight: 700, align: 'right' }); });
  // what the crowd saw
  hearingMap(ctx, 940, 640, 330, h.shots, smooth((age - 300) / 1800));
  mapKey(ctx, 940, 742);
  const side = (v: number | null) => (v === null ? '–' : `${Math.round(v)}°`);
  text(ctx, 'Left', 760, 836, 28, { weight: 600, color: C.dim, align: 'center' }); text(ctx, side(h.leftError), 760, 892, 52, { weight: 800, align: 'center' });
  text(ctx, 'Best', 940, 836, 28, { weight: 600, color: C.dim, align: 'center' }); text(ctx, `${Math.round(h.bestError)}°`, 940, 892, 52, { weight: 800, align: 'center' });
  text(ctx, 'Right', 1120, 836, 28, { weight: 600, color: C.dim, align: 'center' }); text(ctx, side(h.rightError), 1120, 892, 52, { weight: 800, align: 'center' });
  // coaching, then the name
  const tip = coachTip(r);
  panel(ctx, 1330, 96, 480, 356);
  text(ctx, 'To hear better', 1370, 152, 28, { weight: 600, color: C.cyan });
  const used = wrapText(ctx, tip.title, 1370, 204, 400, 40, 46, { weight: 800 });
  wrapText(ctx, tip.tip, 1370, 210 + used * 46, 400, 28, 37, { weight: 500, color: 'rgba(226,236,252,0.86)' });
  nameEntry(f);
}

/** Type on the keyboard, or click the letters. */
function nameEntry(f: Frame) {
  const { ctx, session: s, now, hits } = f, x = 1356, w = 428;
  panel(ctx, 1330, 470, 480, 500);
  text(ctx, 'Your name on the board', 1570, 522, 28, { weight: 600, align: 'center', color: C.dim });
  roundRect(ctx, x, 542, w, 78, 18); ctx.fillStyle = 'rgba(90,209,255,0.16)'; ctx.fill(); ctx.strokeStyle = C.cyan; ctx.lineWidth = 3; ctx.stroke();
  const used = s.name ? fitText(ctx, s.name, 1570, 582, 54, w - 60, { align: 'center', baseline: 'middle', weight: 800 }) : 0;
  if (!s.name) text(ctx, 'Type your name', 1570, 582, 36, { align: 'center', baseline: 'middle', weight: 600, color: C.dim });
  else if (s.name.length < MAX_NAME && now % 1000 < 550) { ctx.fillStyle = C.cyan; ctx.fillRect(1570 + used / 2 + 8, 558, 4, 46); }
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((ch, i) => button(ctx, hits, `key${ch}`, ch, x + (i % 7) * 62, 636 + Math.floor(i / 7) * 56, 56, 50, { px: 28 }));
  button(ctx, hits, 'back', 'Delete', x + 5 * 62, 636 + 3 * 56, 118, 50, { px: 26 });
  button(ctx, hits, 'save', s.name ? 'Save my score' : 'Save as guest', x, 872, w, 78, { primary: true, px: 34 });
}

export function drawSaved(f: Frame) {
  const { ctx, session: s, now } = f, o = s.saveOutcome;
  if (!o || !s.result) return;
  scrim(ctx, 0.6);
  text(ctx, s.savedName, W / 2, 380, 150, { align: 'center', weight: 800, spacing: 14 });
  text(ctx, o.isTopToday ? 'Best ears in the building' : `${ordinal(o.rankToday)} of ${o.playersToday} today`, W / 2, 520, 84, { align: 'center', weight: 800, color: o.isTopToday ? C.amber : C.white });
  text(ctx, `${fmt(s.result.total)} points, ${s.result.hearing.avgError.toFixed(1)}° average miss`, W / 2, 600, 42, { align: 'center', weight: 600, color: C.dim });
  text(ctx, 'Pass the headset on. Click for the next player.', W / 2, 800, 42, { align: 'center', weight: 600 });
  const k = clamp((now - s.phaseAt) / TIMING.savedMs, 0, 1);
  ctx.fillStyle = C.faint; roundRect(ctx, W / 2 - 200, 850, 400, 8, 4); ctx.fill();
  ctx.fillStyle = C.cyan; roundRect(ctx, W / 2 - 200, 850, 400 * (1 - k), 8, 4); ctx.fill();
}
