import { AIM_MAX, H, TIMING, W } from './config';
import { Engine } from './audio/engine';
import { BoothChannel } from './booth/channel';
import { Leaderboard, MemoryStorage } from './booth/leaderboard';
import { createStaffPanel } from './booth/staff';
import { parseStoredVolume, RollingFps, VOLUME_STORAGE_KEY } from './booth/staff-metrics';
import type { LiveState, StorageLike } from './booth/types';
import { clamp, smooth } from './core/math';
import { SurviveRound } from './core/rounds';
import { Session, type SessionEvent } from './core/session';
import { MouseCapture } from './input/mouse-capture';
import { CrowdScreen } from './render/crowd';
import { Figures, type Figure } from './render/figures';
import { drawAttract, drawCheck, drawIntro, drawPaused, drawPlay, drawResults, drawSaved, shotWord, type Frame, type Input, type Pop } from './render/screens';
import { Stage } from './render/stage';
import { Storm } from './render/storm';
import { C, Hits } from './render/ui';

const params = new URLSearchParams(window.location.search);
const view = params.get('view');
const TEST = import.meta.env.DEV || import.meta.env.MODE === 'soak';

function pickStorage(): StorageLike {
  try { const k = 'earshot.probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return new MemoryStorage(); }
}
const storage = pickStorage();
const board = new Leaderboard(storage);
const channel = new BoothChannel();

function pane() { const d = document.createElement('div'); d.className = 'pane'; document.body.append(d); return d; }

/** The crowd's screen. In its own window it listens on the booth channel; in split view it gets the picture directly. */
function startCrowd(direct?: () => LiveState | null) {
  const stage = new Stage(pane(), 'Earshot crowd screen: where everything is, live score and today’s best');
  const screen = new CrowdScreen(board);
  let live: LiveState | null = null;
  channel.on((m) => { if (m.type === 'scores') board.reload(); else live = m.live; });
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    screen.draw(stage.begin(), direct ? direct() : live, now, Date.now());
  };
  requestAnimationFrame(frame);
}

function startGame(): () => LiveState | null {
  const stage = new Stage(pane(), 'Earshot: find the footsteps by ear');
  const storm = new Storm(stage.gl);
  const figures = new Figures();
  const sound = new Engine();
  try {
    const volume = parseStoredVolume(storage.getItem(VOLUME_STORAGE_KEY));
    if (volume !== null) sound.setVolume(volume);
  } catch { /* Storage may be unavailable. */ }
  const hits = new Hits();
  const fps = new RollingFps();
  const openedAt = performance.now();
  const speed = TEST ? clamp(Number(params.get('timeScale') ?? 1) || 1, 1, 32) : 1;
  let pausedAt: number | null = null, pausedFor = 0, runsSaved = 0;
  const clock = (at: number) => openedAt + ((pausedAt ?? at) - openedAt - pausedFor) * speed;
  channel.on((m) => { if (m.type === 'scores') board.reload(); });

  const session = new Session({
    save(r, name) {
      const h = r.hearing;
      const out = board.add({ name, mode: r.mode, score: r.total, tier: r.tier, avgError: h.avgError, bestError: h.bestError, leftError: h.leftError, rightError: h.rightError, stopped: r.survive.hits });
      runsSaved++;
      channel.send({ type: 'scores' });
      return { rankToday: out.rankToday, playersToday: out.playersToday, beatShare: out.beatShare, isTopToday: out.rankToday === 1 };
    },
    ...(TEST && params.has('seed') ? { seed: () => Number(params.get('seed')) } : {}),
  }, clock(performance.now()));

  const staff = createStaffPanel({
    board, channel, sound, storage,
    health: () => ({ fps: fps.average(), uptimeMs: performance.now() - openedAt, runsStarted: session.runsStarted, runsSaved }),
    onOpenChange(open, at) {
      if (open) { mouseWasOurs = capture.active; capture.release(); return hold('staff', at); }
      if (mouseWasOurs && aiming()) loseMouse(at); // the player clicks to take the mouse back
      letGo('staff', at);
    },
  });

  // ---- pausing: while staff have their panel open, and while the player has let go of the mouse

  const holds = new Set<'staff' | 'mouse'>();
  let mouseWasOurs = false, lostAt = 0;
  function hold(why: 'staff' | 'mouse', at: number) { if (!holds.size) { pausedAt = at; sound.hush(); } holds.add(why); }
  function letGo(why: 'staff' | 'mouse', at: number) { if (holds.delete(why) && !holds.size && pausedAt !== null) { pausedFor += at - pausedAt; pausedAt = null; } }
  function loseMouse(at: number) { lostAt = at; hold('mouse', at); }

  /** While someone plays, the mouse belongs to the game: it cannot slide off the screen or onto the crowd's monitor. */
  const capture = new MouseCapture({
    element: stage.hud,
    onMove(dx) {
      if (holds.size || !aiming()) return;
      input = 'mouse';
      session.look(clamp(session.aimDeg + dx * degPerPx(), -AIM_MAX, AIM_MAX), clock(performance.now()));
    },
    onLost() { if (aiming()) loseMouse(performance.now()); },
  });
  /** The same feel as pointing: one screen width turns you all the way round. A small window does not make it twitchy. */
  const degPerPx = () => (2 * (AIM_MAX + 6)) / Math.max(stage.w, 1000);

  /** Back from a pause. Right after Esc a browser refuses for a second or so; then the next click tries again. */
  async function carryOn() {
    const ok = await capture.capture(), at = performance.now();
    if (ok || at - lostAt > 2000) letGo('mouse', at);
  }

  // ---- what the lightning shows

  let yaw = 0;               // where the picture faces: the aim, except while an answer is on screen
  let flash = 0;
  let clear = 0;             // 0: solid fog, 1: the storm has parted
  let clearUntil = -1, clearFor: Figure[] = [], look: number | null = null;
  let pops: Pop[] = [];
  let shotMsg: LiveState['shot'] = null, shotId = 0;
  let nextStrike = 2500;

  /** Where to face so an answer makes sense: both the mark and the walker if they fit, otherwise the walker, with the line running off to your mark. */
  function lookBetween(aim: number, az: number) {
    const gap = aim - az, wide = Math.abs(gap);
    return wide <= 26 ? aim : wide <= 66 ? (aim + az) / 2 : az + Math.sign(gap) * 22;
  }
  function strike(now: number, ms: number, show: Figure[], big = true) { flash = 1; clearUntil = now + ms; clearFor = show; if (big) sound.thunder(); }

  function handle(e: SessionEvent, now: number) {
    if (e.type === 'phase') {
      sound.hush();
      if (e.phase === 'attract') { sound.setFlipped(false); pops = []; shotMsg = null; clearUntil = -1; look = null; nextStrike = now + 2500; }
      if (e.phase === 'intro') sound.tick(true);
      if (e.phase === 'results' || e.phase === 'saved') sound.fanfare();
      sound.setWind(e.phase === 'play' || e.phase === 'check' ? 0.035 : 0.3);
    } else if (e.type === 'round') {
      const r = e.event;
      if (r.type === 'sound') sound.play(r.source);
      else if (r.type === 'shot') {
        const list = r.sources.map((s): Figure => ({ kind: s.kind, gait: s.gait, az: s.az, dist: s.dist, glow: 1 }));
        sound.hush(); strike(now, 1450, list);
        const q = clamp(1 - Math.abs(r.shot.error) / 40, 0, 1); sound.score(r.shot.timedOut || r.shot.fooled ? 0 : q);
        look = lookBetween(r.shot.aim, r.shot.az);
        shotMsg = { aim: r.shot.aim, az: r.shot.az, label: r.shot.timedOut ? 'Too slow' : `${Math.round(Math.abs(r.shot.error))}° off`, good: q > 0.6 && !r.shot.timedOut, id: ++shotId };
      } else if (r.type === 'met') {
        sound.hush(); sound.score(1);
        shotMsg = { aim: session.aimDeg, az: r.source.az, label: 'Got it', good: true, id: ++shotId };
      } else if (r.type === 'check') {
        sound.hush();
        strike(now, 1150, r.sources.map((s) => ({ kind: s.kind, gait: s.gait, az: s.az, dist: s.dist, glow: 1 })));
        look = lookBetween(r.aim, r.az); sound.score(r.result === 'pass' || r.result === 'guided' || r.result === 'flipped' ? 1 : 0.5);
        shotMsg = { aim: r.aim, az: r.az, label: r.result === 'pass' || r.result === 'guided' ? 'Got it' : r.result === 'flipped' ? 'Headset was backwards' : 'Other side', good: r.result !== 'retry', id: ++shotId };
        if (r.result === 'flipped') sound.setFlipped(true);
      } else if (r.type === 'hit') {
        // a soft crack only: the next walker is already on the way, and has to be heard
        strike(now, 380, [{ kind: 'walker', gait: r.source.gait, az: r.source.az, dist: r.source.dist, glow: 1 }], false); sound.thunder(false); sound.score(1);
        pops.push({ az: r.source.az, dist: r.source.dist, label: `+${r.points}`, color: C.mint, at: now });
        shotMsg = { aim: r.aim, az: r.source.az, label: `+${r.points}`, good: true, id: ++shotId };
      } else if (r.type === 'miss') {
        flash = 0.55; sound.thunder(false);
        pops.push({ az: r.aim, dist: 6, label: 'Nobody there', color: C.white, at: now });
        shotMsg = { aim: r.aim, az: null, label: 'Nobody there', good: false, id: ++shotId };
      } else if (r.type === 'tagged') {
        strike(now, 450, [{ kind: 'walker', gait: r.source.gait, az: r.source.az, dist: 1.9, glow: 1 }], false); sound.tagged();
        pops.push({ az: session.aimDeg, dist: 6, label: `They got you  ${r.points}`.replace('-', '−'), color: C.coral, at: now });
        shotMsg = { aim: session.aimDeg, az: r.source.az, label: 'Got you!', good: false, id: ++shotId };
      }
    }
  }

  // ---- input: mouse, touch or keyboard

  const keys = new Set<string>();
  let input: Input = 'mouse'; // so the instructions match what the player is using
  let touch: { x: number; y: number; moved: boolean; id: number } | null = null;
  const aiming = () => session.phase === 'check' || session.phase === 'intro' || session.phase === 'play';
  const aimFromX = (x: number) => clamp(((x - W / 2) / (W / 2)) * (AIM_MAX + 6), -AIM_MAX, AIM_MAX);

  function press(id: string | null, now: number, aim = 0) {
    if (session.phase === 'attract') {
      if (id !== 'duo' && id !== 'solo' && id !== 'skip') return;
      sound.click();
      if (input === 'mouse') void capture.capture();
      session.start(now, id === 'duo' ? 'duo' : 'solo', aim, id === 'skip');
      return;
    }
    if (session.phase === 'saved' && now - session.phaseAt > 1200) { session.reset(now); return; }
    // the last round ends mid-click, so give people a moment before a click can save
    if (session.phase !== 'results' || !id || now - session.phaseAt < 800) return;
    sound.click();
    if (id === 'save') session.submit(now);
    else if (id === 'back') session.backspace(now);
    else if (id.startsWith('key')) session.typeName(id.slice(3), now);
  }

  window.addEventListener('pointermove', (e) => {
    if (holds.size || capture.active) return;
    const now = clock(e.timeStamp), [x, y] = stage.toLogical(e.clientX, e.clientY);
    if (touch && e.pointerId === touch.id) {
      const dx = e.clientX - touch.x;
      if (Math.abs(dx) + Math.abs(e.clientY - touch.y) > 10) touch.moved = true;
      if (touch.moved && aiming()) { session.look(clamp(session.aimDeg + (dx / stage.w) * 150, -AIM_MAX, AIM_MAX), now); touch.x = e.clientX; touch.y = e.clientY; }
      return;
    }
    hits.hover = hits.at(x, y);
    if (e.pointerType === 'touch') return;
    if (e.movementX || e.movementY) input = 'mouse';
    if (aiming()) session.look(aimFromX(x), now); else session.lastInputAt = now;
  });
  window.addEventListener('pointerdown', (e) => {
    if (staff.isOpen()) return;
    sound.unlock();
    if (holds.has('mouse')) { void carryOn(); return; }
    input = e.pointerType === 'touch' ? 'touch' : 'mouse';
    const now = clock(e.timeStamp), [x, y] = stage.toLogical(e.clientX, e.clientY);
    if (e.pointerType === 'touch' && aiming()) { touch = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; return; }
    if (aiming()) { if (!capture.active) session.look(aimFromX(x), now); session.fire(now); return; }
    press(hits.at(x, y), now, e.pointerType === 'touch' ? 0 : aimFromX(x));
  });
  const lift = (e: PointerEvent) => { if (!touch || e.pointerId !== touch.id) return; if (!touch.moved && e.type === 'pointerup') session.fire(clock(e.timeStamp)); touch = null; };
  window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift);
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('keyup', (e) => keys.delete(e.key));
  window.addEventListener('keydown', (e) => {
    if (staff.isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    sound.unlock();
    const now = clock(e.timeStamp), go = e.key === ' ' || e.key === 'Enter';
    if (holds.has('mouse')) { if (go) { e.preventDefault(); void carryOn(); } return; }
    if (go || e.key.startsWith('Arrow')) input = 'keys';
    if (aiming()) { if (go && !e.repeat) { e.preventDefault(); session.fire(now); } else if (e.key.startsWith('Arrow')) { e.preventDefault(); keys.add(e.key); } return; }
    if (session.phase === 'attract') { if (go) press('solo', now); else if (e.key.toLowerCase() === 'f') press('duo', now); return; }
    if (session.phase === 'saved') { if (go) press(null, now); return; }
    if (e.key === 'Enter') press('save', now);
    else if (e.key === 'Backspace') session.backspace(now);
    else if (e.key.length === 1) session.typeName(e.key, now);
  });

  // ---- the picture for the crowd

  const snapshot = (now: number): LiveState => {
    const r = session.round, res = session.phase === 'results' || session.phase === 'saved' ? session.result : null;
    return {
      phase: session.phase, mode: session.mode, round: session.kind, aim: session.aimDeg, score: session.score,
      left: r instanceof SurviveRound ? r.timeLeftMs(now) / 1000 : null,
      sources: session.sources.map((s) => ({ id: s.id, kind: s.kind, gait: s.gait, az: s.az, dist: s.dist, sounds: s.sounds })),
      shot: shotMsg,
      card: res ? { avgError: res.hearing.avgError, score: res.total, tier: res.tier, shots: res.hearing.shots.map((s) => ({ aim: s.aim, az: s.az })) } : null,
      at: Date.now(),
    };
  };
  let lastSent = 0, sentPhase = '';

  // ---- loop

  let last = clock(performance.now()), lastReal = performance.now();
  function frame(t: number) {
    requestAnimationFrame(frame); // first, so an error in one frame can never freeze the booth
    fps.frame(t);
    const now = clock(t), dt = clamp(now - last, 0, 50 * speed), real = clamp(t - lastReal, 0, 100);
    last = now; lastReal = t;
    if (aiming() && keys.size) { const d = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0); if (d) session.look(clamp(session.aimDeg + d * dt * 0.095, -AIM_MAX, AIM_MAX), now); }
    if (holds.has('mouse') && t - lostAt > TIMING.pausedMs) { letGo('mouse', t); session.reset(clock(t)); } // nobody came back
    if (!aiming()) { capture.release(); letGo('mouse', t); }
    session.update(now);
    for (const e of session.events.splice(0)) handle(e, now);
    // a preview is always straight ahead, wherever the mouse is
    sound.update(session.phase === 'intro' ? 0 : session.aimDeg, session.sources);

    // fog, lightning and camera
    const meeting = session.phase === 'check' && session.check?.phase === 'meet', card = session.phase === 'intro' ? session.preview : null, shown = meeting || !!card;
    if (shown) { clearUntil = now + 30; clearFor = session.sources.map((s): Figure => ({ kind: s.kind, gait: s.gait, az: s.az, dist: s.dist, glow: !card || card.active(now) === s ? 1 : 0.3 })); }
    const open = now < clearUntil;
    if (session.phase === 'attract') {
      if (now > nextStrike) { nextStrike = now + 6500; strike(now, 1500, [{ kind: 'walker', az: -21, dist: 5.2, glow: 1 }, { kind: 'walker', az: 24, dist: 6.5, glow: 1 }, { kind: 'walker', az: 5, dist: 11, glow: 0.9 }], false); }
      look = Math.sin(now / 9000) * 6;
    } else if (session.phase === 'intro' && session.preview) look = 0;
    else if (!open || meeting) look = null;
    clear = clamp(clear + (open ? dt / (shown ? 420 : 130) : -dt / (session.check?.phase === 'fog' ? 1300 : 420)), 0, 1);
    flash *= Math.exp(-dt / 170);
    const target = look ?? (aiming() ? session.aimDeg : yaw);
    yaw += (target - yaw) * (1 - Math.exp(-real / (look === null ? 28 : 130)));
    const over = session.phase === 'results' || session.phase === 'saved';
    const fog = over ? 0.62 : 1 - smooth(clear);
    storm.draw(stage.w, stage.h, now, real, yaw, fog, flash, clear > 0 && !over ? figures.render(clearFor, yaw, now, W / H) : null);

    const ctx = stage.begin();
    if (!storm.ok) { ctx.fillStyle = '#31455C'; ctx.fillRect(0, 0, W, H); }
    hits.clear();
    pops = pops.filter((p) => now - p.at < 1100);
    const f: Frame = { ctx, now, session, hits, board, yaw, soundOn: sound.enabled, pops, input };
    switch (session.phase) {
      case 'attract': drawAttract(f); break;
      case 'check': drawCheck(f); break;
      case 'intro': drawIntro(f); break;
      case 'play': drawPlay(f); break;
      case 'results': drawResults(f); break;
      case 'saved': drawSaved(f); break;
    }
    if (holds.has('mouse')) drawPaused(f);
    stage.hud.style.cursor = aiming() ? 'none' : hits.hover ? 'pointer' : 'default';
    if (t - lastSent > 33 || sentPhase !== session.phase) { lastSent = t; sentPhase = session.phase; channel.send({ type: 'live', live: snapshot(now) }); }
  }
  requestAnimationFrame(frame);

  if (TEST) (window as unknown as { earshot: unknown }).earshot = { session, board, stage, sound, storm, shotWord, capture,
    pxToAim: (deg: number) => (deg - session.aimDeg) / degPerPx(),
    testClock: () => clock(performance.now()), isPaused: () => pausedAt !== null,
    clientForAim: (deg: number) => stage.toClient(W / 2 + (deg / (AIM_MAX + 6)) * (W / 2), H / 2),
    clientFor: (id: string) => { const b = hits.list.find((x) => x.id === id); return b ? stage.toClient(b.x + b.w / 2, b.y + b.h / 2) : null; } };
  return () => snapshot(clock(performance.now()));
}

if (view === 'crowd' || view === 'board') { document.title = 'Earshot: crowd screen'; startCrowd(); }
else if (view === 'split') { document.body.classList.add('split'); const live = startGame(); startCrowd(live); }
else startGame();
