import type { RunResult } from './session';

/** One honest, useful sentence about how someone listens. Checked in order: the biggest problem wins. */
export function coachTip(r: RunResult): { title: string; tip: string } {
  const h = r.hearing;
  const L = h.leftError, R = h.rightError;
  if (h.timeouts >= 3) return { title: 'Trust your first guess', tip: 'You ran out of time a lot. Turn toward the sound at once, then correct on the next step.' };
  if (h.fooled >= 2) return { title: 'The bell got you', tip: 'Steps are short and dry. If it rings on, it is not a person: tune it out.' };
  if (L !== null && R !== null && Math.abs(L - R) >= 7) {
    const weak = L > R ? 'left' : 'right';
    return { title: `Your ${weak} side is weaker`, tip: `You miss by ${Math.round(Math.max(L, R))}° on the ${weak} and ${Math.round(Math.min(L, R))}° on the other. Turn a little further when you hear steps there.` };
  }
  if (Math.abs(h.bias) >= 5) {
    const side = h.bias < 0 ? 'left' : 'right';
    return { title: `You aim ${Math.round(Math.abs(h.bias))}° too far ${side}`, tip: 'Keep turning until the steps sound the same in both ears. Then click.' };
  }
  if (r.survive.tags >= 2) return { title: 'Loudest first', tip: 'The loudest, fastest steps are the closest. Deal with those before the quiet ones.' };
  if (h.avgError > 12) return { title: 'Swing past it, then back', tip: 'Sweep across the sound. The spot where it jumps from one ear to the other is the answer.' };
  if (h.avgMs > 3500) return { title: 'Accurate. Now go faster', tip: 'Your aim is good after two steps. You are waiting for four.' };
  return { title: 'Serious ears', tip: 'Next time, call the distance too. Loud and fast is close, soft and slow is far.' };
}
