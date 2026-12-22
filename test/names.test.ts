import { cleanName, GUEST, MAX_NAME } from '../src/core/names';

describe('Names on the public board', () => {
  it('keeps real names, including ones that contain a blocked word', () => {
    for (const n of ['AMOL', 'ISHITA', 'AKSHITA', 'SHITAL', 'CASSIE', 'NAZIR', 'HANCOCK', 'TITAN', 'SIRIPORN', 'DIKSHA', 'C9FAN', 'R2D2']) expect(cleanName(n)).toBe(n);
  });
  it('replaces offensive names, also when digits stand in for letters', () => {
    for (const n of ['fuck', 'xfuckx', 'sh1t', 'n1gger', 'A55', 'b1tch', 'KKK', 'nazi']) expect(cleanName(n)).toBe('PLAYER');
  });
  it('tidies what was typed', () => {
    expect(cleanName(' amol h ')).toBe('AMOLH');
    expect(cleanName('')).toBe(GUEST);
    expect(cleanName('!!!')).toBe(GUEST);
    expect(cleanName('ABCDEFGHIJKLMNOP')).toHaveLength(MAX_NAME);
  });
});
