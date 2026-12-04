import { authGate, shouldOpenAvatar } from './auth-gate';

describe('auth gate', () => {
  test('sends a signed-out visitor to the welcome screens', () => {
    const gate = authGate({ signedIn: false, recovery: false });
    expect(gate.showAuthScreens).toBe(true);
    expect(gate.showApp).toBe(false);
    expect(gate.showRecovery).toBe(false);
    expect(gate.appRedirect).toBe('/welcome');
  });

  test('keeps a recovery session on the password screen and out of the app', () => {
    const gate = authGate({ signedIn: false, recovery: true });
    expect(gate.showRecovery).toBe(true);
    expect(gate.showApp).toBe(false);
    expect(gate.showAuthScreens).toBe(false);
    expect(gate.appRedirect).toBe('/reset-password');
    expect(gate.authScreensRedirect).toBe('/reset-password');
  });

  test('opens the app only after a full login', () => {
    const gate = authGate({ signedIn: true, recovery: false });
    expect(gate.showApp).toBe(true);
    expect(gate.recoveryRedirect).toBe('/');
    expect(gate.authScreensRedirect).toBe('/');
  });

  test('keeps an expired reset link on the reset screen and lets them ask again', () => {
    const gate = authGate({ signedIn: false, recovery: false, linkError: true });
    expect(gate.showRecovery).toBe(true);
    expect(gate.showAuthScreens).toBe(true);
    expect(gate.showApp).toBe(false);
    expect(gate.appRedirect).toBe('/reset-password');
    expect(gate.recoveryRedirect).toBe('/welcome');
  });

  test('opens the avatar step after sign-up until that step is done', () => {
    expect(shouldOpenAvatar(true, '/')).toBe(true);
    expect(shouldOpenAvatar(true, '/avatar')).toBe(false);
    expect(shouldOpenAvatar(false, '/')).toBe(false);
  });
});
