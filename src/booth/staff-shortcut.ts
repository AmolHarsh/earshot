export interface StaffShortcutEvent {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
}

export function isStaffShortcut(event: StaffShortcutEvent): boolean {
  return event.ctrlKey && event.altKey && (event.key.toLowerCase() === 's' || event.code === 'KeyS');
}