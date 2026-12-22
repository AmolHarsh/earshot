/** Names go on a public screen, so they stay short: a first name or a gamertag. */
export const MAX_NAME = 10;
export const NAME_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** Shown when someone saves without typing a name. */
export const GUEST = 'GUEST';
/** Shown instead of a name that has no place on a screen at a family event. */
const REPLACED = 'PLAYER';

/**
 * Two short lists. The first is refused anywhere in a name. The second only as the whole name, because those letters
 * sit inside real ones: Ishita, Cassie, Nazir, Hancock. Staff can still clear the board if something slips through.
 */
const ANYWHERE = ['FUCK', 'FCUK', 'NIGGER', 'NIGGA', 'FAGGOT', 'BITCH', 'CUNT', 'WHORE', 'PUSSY', 'PENIS', 'VAGINA', 'DICKHEAD', 'ASSHOLE', 'BULLSHIT', 'HITLER'];
const WHOLE = new Set(['ASS', 'ARSE', 'FUK', 'FUC', 'FCK', 'FKU', 'FUKU', 'CUM', 'DIK', 'COCK', 'KKK', 'NIG', 'NGR', 'FAG', 'SEX', 'SEXY', 'TIT', 'TITS', 'XXX', 'WTF', 'STFU', 'KYS', 'SHIT', 'SHITTY', 'SLUT', 'TWAT', 'WANKER', 'RAPE', 'RAPIST', 'PORN', 'NAZI', 'BOOBS']);
const LOOKALIKE: Record<string, string> = { 0: 'O', 1: 'I', 3: 'E', 4: 'A', 5: 'S', 7: 'T', 8: 'B' };

export function cleanName(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_NAME);
  if (!s) return GUEST;
  const read = s.replace(/[0134578]/g, (d) => LOOKALIKE[d]);
  return WHOLE.has(read) || ANYWHERE.some((w) => read.includes(w)) ? REPLACED : s;
}
