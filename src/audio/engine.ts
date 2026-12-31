import { GAITS, SOUND, type Gait } from '../config';
import type { Source } from '../core/rounds';
import { bell, footstep } from './synth';

const STEP_VARIANTS = 10;
const BELL_VARIANTS = 3;
const VOICES = 8;

interface Voice { id: number; panner: PannerNode; gain: GainNode; lastAt: number; az: number; dist: number; testBypass: boolean }

/** How loud the nth ring of a bell is. */
export function bellLevel(ring: number) { return SOUND.bell * SOUND.bellFadeIn[Math.min(ring, SOUND.bellFadeIn.length) - 1]; }

/**
 * The 3D sound. Every source is placed around the player with an HRTF panner: the browser's built-in model of how a head
 * and two ears colour sound from each direction. The scene turns with the player's aim, so a sound you look at sits dead centre.
 * A fixed pool of voices is reused, so the booth can run all day without piling up audio nodes.
 */
export class Engine {
  ctx: AudioContext | null = null;
  enabled = true;
  private master!: GainNode;
  private world!: GainNode;
  private ui!: GainNode;
  private straight!: GainNode;
  private crossed!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private windGain!: GainNode;
  private voices: Voice[] = [];
  private steps = {} as Record<Gait, AudioBuffer[]>;
  private bells: AudioBuffer[] = [];
  private noise!: AudioBuffer;
  private yaw = 0;
  private volume = 0.9;
  private flipped = false;
  private n = 0;
  private testId = 0;
  private testSteps: AudioBufferSourceNode[] = [];

  /** Browsers only allow sound after a click, so the first click builds everything. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    if (typeof AudioContext === 'undefined') return;
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const toBuffer = (d: Float32Array) => { const b = c.createBuffer(1, d.length, c.sampleRate); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; };
    for (const g of GAITS) this.steps[g] = Array.from({ length: STEP_VARIANTS }, (_, i) => toBuffer(footstep(c.sampleRate, 11 + i, g)));
    this.bells = Array.from({ length: BELL_VARIANTS }, (_, i) => toBuffer(bell(c.sampleRate, 5 + i)));
    const nd = new Float32Array(c.sampleRate * 4);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = toBuffer(nd);

    // world -> (straight or swapped ears) -> limiter -> volume -> headphones
    this.world = c.createGain(); this.world.channelCount = 2; this.world.channelCountMode = 'explicit';
    const split = c.createChannelSplitter(2), merge = c.createChannelMerger(2);
    this.straight = c.createGain(); this.crossed = c.createGain();
    this.world.connect(this.straight); this.world.connect(split);
    split.connect(merge, 0, 1); split.connect(merge, 1, 0); merge.connect(this.crossed);
    this.limiter = new DynamicsCompressorNode(c, { threshold: -6, knee: 3, ratio: 12, attack: 0.002, release: 0.12 });
    this.master = c.createGain();
    this.straight.connect(this.limiter); this.crossed.connect(this.limiter);
    this.ui = c.createGain(); this.ui.gain.value = 0.5; this.ui.connect(this.limiter);
    this.limiter.connect(this.master).connect(c.destination);

    for (let i = 0; i < VOICES; i++) {
      const panner = new PannerNode(c, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: SOUND.refDist, rolloffFactor: SOUND.rolloff, maxDistance: 60 });
      const gain = c.createGain();
      gain.connect(panner).connect(this.world);
      this.voices.push({ id: 0, panner, gain, lastAt: -1, az: 0, dist: 5, testBypass: false });
    }
    this.startWind();
    this.apply();
  }

  private apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.straight.gain.value = this.flipped ? 0 : 1;
    this.crossed.gain.value = this.flipped ? 1 : 0;
  }
  setEnabled(on: boolean) { this.enabled = on; this.apply(); }
  setVolume(v: number) { this.volume = Math.min(1, Math.max(0, v)); this.apply(); }
  getVolume() { return this.volume; }
  /** The headset is on backwards: swap the ears for this player. */
  setFlipped(on: boolean) { if (on !== this.flipped) { this.flipped = on; this.apply(); } }

  /** Follow the player's aim and the walkers, every frame. */
  update(yaw: number, sources: readonly Source[]) {
    this.yaw = yaw;
    if (!this.ctx) return;
    for (const v of this.voices) {
      const s = sources.find((x) => x.id === v.id);
      if (s) { v.az = s.az; v.dist = s.dist; }
      if (v.id && !v.testBypass) this.place(v);
    }
  }
  private place(v: Voice, now = false) {
    const c = this.ctx!;
    const a = ((v.az - this.yaw) * Math.PI) / 180;
    const x = Math.sin(a) * v.dist, z = -Math.cos(a) * v.dist;
    if (now) { v.panner.positionX.setValueAtTime(x, c.currentTime); v.panner.positionZ.setValueAtTime(z, c.currentTime); }
    else { v.panner.positionX.setTargetAtTime(x, c.currentTime, 0.012); v.panner.positionZ.setTargetAtTime(z, c.currentTime, 0.012); }
  }

  /** A walker takes a step, or a bell rings. */
  play(s: Source) {
    if (!this.ctx) return;
    this.playAt(s, this.ctx.currentTime);
  }
  private playAt(s: Source, at: number, finalTestStep = false): AudioBufferSourceNode {
    const c = this.ctx!;
    let v = this.voices.find((x) => x.id === s.id);
    if (!v) {
      v = this.voices.reduce((a, b) => (b.lastAt < a.lastAt ? b : a));
      this.restoreVoice(v);
      v.id = s.id; v.az = s.az; v.dist = s.dist;
      v.gain.gain.cancelScheduledValues(c.currentTime);
      v.gain.gain.setValueAtTime(1, c.currentTime);
      this.place(v, true);
    }
    v.lastAt = c.currentTime;
    if (s.kind === 'bell') v.gain.gain.setValueAtTime(bellLevel(s.sounds), c.currentTime);
    const src = c.createBufferSource();
    src.buffer = s.kind === 'bell' ? this.bells[s.id % BELL_VARIANTS] : this.steps[s.gait][(s.sounds + Math.abs(s.id) * 3) % STEP_VARIANTS];
    src.playbackRate.value = s.kind === 'bell' ? 1 : s.sounds % 2 ? 1.04 : 0.97;
    src.connect(v.gain);
    if (finalTestStep) src.onended = () => {
      if (v!.id !== s.id || !v!.testBypass) return;
      v!.gain.gain.setTargetAtTime(0, c.currentTime, 0.03);
      v!.id = 0;
      this.restoreVoice(v!);
    };
    src.start(at);
    return src;
  }
  /** Play three footsteps at a fixed headset direction, independently of the game and backwards-headset setting. */
  testHeadset(az: number) {
    if (!this.ctx || !Number.isFinite(az)) return;
    const c = this.ctx;
    // a new test replaces the last one, so two quick presses never play both sides at once
    for (const old of this.testSteps) old.stop();
    this.testSteps = [];
    const id = -(++this.testId);
    const v = this.voices.reduce((a, b) => (b.lastAt < a.lastAt ? b : a));
    this.restoreVoice(v);
    v.id = id; v.az = this.yaw + az; v.dist = 5;
    v.gain.gain.cancelScheduledValues(c.currentTime);
    v.gain.gain.setValueAtTime(1, c.currentTime);
    v.panner.disconnect();
    v.panner.connect(this.limiter);
    v.testBypass = true;
    this.place(v, true);
    for (let sounds = 0; sounds < 3; sounds++) {
      this.testSteps.push(this.playAt({ id, kind: 'walker', az: this.yaw + az, az0: az, dist: 5, drift: 0, speed: 0, bornAt: 0, nextSoundAt: 0, everyMs: 0, sounds, gait: 'boots' }, c.currentTime + sounds * 0.42, sounds === 2));
    }
  }
  private restoreVoice(v: Voice) {
    if (!v.testBypass) return;
    v.panner.disconnect();
    v.panner.connect(this.world);
    v.testBypass = false;
  }
  /** Quickly silence the scene, e.g. when a shot has been taken and the answer is on screen. */
  hush() { if (this.ctx) for (const v of this.voices) { if (!v.id) continue; v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); v.id = 0; this.restoreVoice(v); } }

  private startWind() {
    const c = this.ctx!;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 240, Q: 0.4 });
    this.windGain = c.createGain(); this.windGain.gain.value = 0.05;
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 0.09; depth.gain.value = 110; lfo.connect(depth).connect(f.frequency); lfo.start();
    src.connect(f).connect(this.windGain).connect(this.ui); src.start();
  }
  /** The storm drops to a whisper while someone is listening. */
  setWind(level: number) { if (this.ctx) this.windGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.25); }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ui); o.start(t); o.stop(t + dur + 0.02);
  }
  private burst(dur: number, vol: number, from: number, to: number, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = this.noise;
    const f = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: from, Q: 0.5 });
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.ui); src.start(t, this.n++ % 3, dur + 0.05);
  }
  /** Lightning: a crack and a rolling tail. The small one is short and soft, for when someone is still listening for the next step. */
  thunder(big = true) {
    if (!big) { this.burst(0.09, 0.22, 5000, 900); this.burst(0.3, 0.14, 700, 80, 0.03); return; }
    this.burst(0.12, 0.6, 8000, 1200); this.burst(1.3, 0.55, 900, 60, 0.03); this.tone(70, 0.8, 'sine', 0.4, 34);
  }
  score(quality: number) {
    if (quality > 0.85) [784, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.5, undefined, 0.12 + i * 0.07));
    else if (quality > 0.4) this.tone(659, 0.18, 'triangle', 0.4, 880, 0.12);
    else this.tone(220, 0.25, 'sine', 0.4, 150, 0.12);
  }
  tagged() { this.tone(160, 0.45, 'sawtooth', 0.26, 50); this.burst(0.3, 0.4, 2500, 200); }
  tick(final = false) { this.tone(final ? 1046 : 698, final ? 0.2 : 0.07, 'triangle', 0.3); }
  click() { this.tone(560, 0.05, 'triangle', 0.25); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.26, 'triangle', 0.4, undefined, i * 0.1)); }
}
