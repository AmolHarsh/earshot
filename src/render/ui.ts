export const FONT = '"SF Pro Display", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';

/** Two colours carry the whole game: amber is what is really out there, cyan is where you pointed. */
export const C = {
  white: '#F4F8FF',
  ink: '#060B18',
  amber: '#FFB454',
  cyan: '#5AD1FF',
  coral: '#FF7A6B',
  mint: '#6FF0C0',
  dim: 'rgba(226,236,252,0.66)',
  faint: 'rgba(226,236,252,0.2)',
  panel: 'rgba(5,10,24,0.66)',
  panelLine: 'rgba(200,222,255,0.16)',
};

export function font(px: number, weight = 700) { return `${weight} ${px}px ${FONT}`; }

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, opts: {
  weight?: number; color?: string; align?: CanvasTextAlign; baseline?: CanvasTextBaseline; alpha?: number; shadow?: boolean; spacing?: number;
} = {}) {
  ctx.save();
  ctx.font = font(px, opts.weight ?? 700);
  ctx.fillStyle = opts.color ?? C.white;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  if ('letterSpacing' in ctx && opts.spacing) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${opts.spacing}px`;
  if (opts.shadow) { ctx.shadowColor = 'rgba(0,10,40,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4; }
  ctx.fillText(s, x, y);
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 28, fill = C.panel) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = C.panelLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** Clickable areas registered while drawing a frame; the next click is tested against them. */
export interface Hit { x: number; y: number; w: number; h: number; id: string }
export class Hits {
  list: Hit[] = [];
  hover: string | null = null;
  clear() { this.list.length = 0; }
  add(id: string, x: number, y: number, w: number, h: number) { this.list.push({ id, x, y, w, h }); }
  at(px: number, py: number): string | null {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b.id;
    }
    return null;
  }
}

export function button(ctx: CanvasRenderingContext2D, hits: Hits, id: string, label: string, x: number, y: number, w: number, h: number, opts: {
  primary?: boolean; px?: number;
} = {}) {
  const hover = hits.hover === id;
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  if (opts.primary) {
    ctx.fillStyle = hover ? '#FFFFFF' : C.white;
    ctx.shadowColor = 'rgba(90,209,255,0.45)';
    ctx.shadowBlur = hover ? 40 : 20;
  } else {
    ctx.fillStyle = hover ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.14)';
  }
  ctx.fill();
  ctx.restore();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.px ?? Math.round(h * 0.4), { align: 'center', baseline: 'middle', weight: 700, color: opts.primary ? C.ink : C.white });
  hits.add(id, x, y, w, h);
}

/** One line of text, made smaller if it would not fit. */
export function fitText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, maxW: number, opts: NonNullable<Parameters<typeof text>[5]> = {}) {
  ctx.save(); ctx.font = font(px, opts.weight ?? 700); const w = ctx.measureText(s).width; ctx.restore();
  const size = w > maxW ? px * (maxW / w) : px;
  text(ctx, s, x, y, size, opts);
  return Math.min(w, maxW);
}

export function fmt(n: number) { return Math.round(n).toLocaleString('en-US'); }

/** Draw text wrapped to a maximum width; returns the number of lines used. */
export function wrapText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, px: number, lineH: number, opts: { weight?: number; color?: string; alpha?: number } = {}) {
  ctx.save();
  ctx.font = font(px, opts.weight ?? 600);
  const words = s.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  ctx.restore();
  lines.forEach((l, i) => text(ctx, l, x, y + i * lineH, px, { weight: opts.weight ?? 600, color: opts.color, alpha: opts.alpha }));
  return lines.length;
}
