import { H, W } from '../config';

/** One 16:9 screen inside the window: a storm layer and a crisp drawing layer on top, scaled to fit its box. */
export class Stage {
  readonly root: HTMLDivElement;
  readonly gl = document.createElement('canvas');
  readonly hud = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  /** Size of the 16:9 picture in CSS pixels. */
  w = 1; h = 1; scale = 1;

  constructor(parent: HTMLElement, label: string) {
    this.root = document.createElement('div');
    this.root.className = 'stage';
    this.hud.setAttribute('role', 'img'); this.hud.setAttribute('aria-label', label);
    this.root.append(this.gl, this.hud);
    parent.append(this.root);
    this.ctx = this.hud.getContext('2d')!;
    this.fit();
    new ResizeObserver(() => this.fit()).observe(parent);
  }
  fit() {
    const p = this.root.parentElement!;
    this.scale = Math.min(p.clientWidth / W, p.clientHeight / H) || 0.1;
    this.w = W * this.scale; this.h = H * this.scale;
    this.root.style.width = `${this.w}px`; this.root.style.height = `${this.h}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.hud.width = Math.round(this.w * dpr); this.hud.height = Math.round(this.h * dpr);
  }
  begin() {
    const k = this.hud.width / W;
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
    this.ctx.clearRect(0, 0, W, H);
    return this.ctx;
  }
  toLogical(clientX: number, clientY: number): [number, number] {
    const r = this.root.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * W, ((clientY - r.top) / r.height) * H];
  }
  toClient(x: number, y: number): [number, number] {
    const r = this.root.getBoundingClientRect();
    return [r.left + (x / W) * r.width, r.top + (y / H) * r.height];
  }
}
