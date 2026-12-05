import { adminBadgeLabel, adminScreenGate } from './admin-gate';
import { restoreVisible } from './admin';

describe('admin access', () => {
  test('shows the badge and the screen only for an admin', () => {
    expect(adminBadgeLabel(true)).toBe('מנהל');
    expect(adminBadgeLabel(false)).toBeNull();
    expect(adminScreenGate({ signedIn: true, adminKnown: true, isAdmin: true })).toBe('show');
    expect(adminScreenGate({ signedIn: true, adminKnown: true, isAdmin: false })).toBe('redirect');
    expect(adminScreenGate({ signedIn: false, adminKnown: true, isAdmin: false })).toBe('redirect');
    expect(adminScreenGate({ signedIn: true, adminKnown: false, isAdmin: false })).toBe('loading');
  });

  test('restore is offered only when the photo is hidden', () => {
    expect(restoreVisible('2026-12-05T00:00:00Z')).toBe(true);
    expect(restoreVisible(null)).toBe(false);
    expect(restoreVisible(undefined)).toBe(false);
    expect(restoreVisible('')).toBe(false);
  });
});
