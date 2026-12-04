export type AuthGate = {
  showApp: boolean;
  showRecovery: boolean;
  showAuthScreens: boolean;
  appRedirect: '/welcome' | '/reset-password';
  recoveryRedirect: '/' | '/welcome';
  authScreensRedirect: '/' | '/reset-password';
};

export function authGate(state: { signedIn: boolean; recovery: boolean }): AuthGate {
  return {
    showApp: state.signedIn,
    showRecovery: state.recovery,
    showAuthScreens: !state.signedIn && !state.recovery,
    appRedirect: state.recovery ? '/reset-password' : '/welcome',
    recoveryRedirect: state.signedIn ? '/' : '/welcome',
    authScreensRedirect: state.recovery ? '/reset-password' : '/',
  };
}

/** After sign-up, stay on the optional photo step until it is finished. */
export function shouldOpenAvatar(needsAvatar: boolean, pathname: string): boolean {
  if (!needsAvatar) return false;
  return pathname !== '/avatar' && !pathname.endsWith('/avatar');
}
