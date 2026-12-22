import { isStaffShortcut } from '../src/booth/staff-shortcut';

describe('staff panel shortcut', () => {
  it('recognizes Ctrl+Option+S on Mac using the physical key code', () => {
    expect(isStaffShortcut({ key: 'ß', code: 'KeyS', ctrlKey: true, altKey: true })).toBe(true);
    expect(isStaffShortcut({ key: 's', code: 'KeyA', ctrlKey: true, altKey: true })).toBe(true);
  });

  it('requires both Ctrl and Alt', () => {
    expect(isStaffShortcut({ key: 's', code: 'KeyS', ctrlKey: true, altKey: false })).toBe(false);
    expect(isStaffShortcut({ key: 's', code: 'KeyS', ctrlKey: false, altKey: true })).toBe(false);
  });
});