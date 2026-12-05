import { PRODUCT_CONFIG } from './product-config';
import { displayNameChangeAllowed, emailIsVerified } from './account-gate';

describe('open beta account', () => {
  test('a vote or upload needs a confirmed email', () => {
    expect(emailIsVerified(null)).toBe(false);
    expect(emailIsVerified(undefined)).toBe(false);
    expect(emailIsVerified('')).toBe(false);
    expect(emailIsVerified('2026-12-05T00:00:00Z')).toBe(true);
    expect(PRODUCT_CONFIG.emailUnverifiedCannotVoteOrUpload).toBe(true);
    expect(PRODUCT_CONFIG.storeBirthDate).toBe(false);
  });

  test('a display name can change once in the configured week', () => {
    const changedAt = '2026-12-01T00:00:00Z';
    const changedMs = Date.parse(changedAt);
    const day = 24 * 60 * 60 * 1000;
    expect(displayNameChangeAllowed(null, changedMs)).toBe(true);
    expect(displayNameChangeAllowed(changedAt, changedMs + 6 * day)).toBe(false);
    expect(
      displayNameChangeAllowed(
        changedAt,
        changedMs + PRODUCT_CONFIG.displayNameChangeIntervalDays * day,
      ),
    ).toBe(true);
  });
});
