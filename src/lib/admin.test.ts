import { adminBadgeLabel, adminScreenGate } from './admin-gate';

describe('admin access', () => {
  test('shows the badge and the screen only for an admin', () => {
    expect(adminBadgeLabel(true)).toBe('מנהל');
    expect(adminBadgeLabel(false)).toBeNull();
    expect(adminScreenGate({ signedIn: true, adminKnown: true, isAdmin: true })).toBe('show');
    expect(adminScreenGate({ signedIn: true, adminKnown: true, isAdmin: false })).toBe('redirect');
    expect(adminScreenGate({ signedIn: false, adminKnown: true, isAdmin: false })).toBe('redirect');
    expect(adminScreenGate({ signedIn: true, adminKnown: false, isAdmin: false })).toBe('loading');
  });
});
