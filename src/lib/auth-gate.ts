export type AuthGate = {
  showApp: boolean;
  showRecovery: boolean;
  showAuthScreens: boolean;
  appRedirect: '/welcome' | '/reset-password';
  recoveryRedirect: '/' | '/welcome';
  authScreensRedirect: '/' | '/reset-password';
};

export function authGate(state: {
  signedIn: boolean;
  recovery: boolean;
  linkError?: boolean;
}): AuthGate {
  const linkError = Boolean(state.linkError);
  const showReset = state.recovery || linkError;
  return {
    showApp: state.signedIn && !linkError,
    showRecovery: showReset,
    showAuthScreens: (!state.signedIn && !state.recovery) || linkError,
    appRedirect: showReset ? '/reset-password' : '/welcome',
    recoveryRedirect: state.signedIn && !linkError ? '/' : '/welcome',
    authScreensRedirect: state.recovery && !linkError ? '/reset-password' : '/',
  };
}

/** After sign-up, stay on the optional photo step until it is finished. */
export function shouldOpenAvatar(needsAvatar: boolean, pathname: string): boolean {
  if (!needsAvatar) return false;
  return pathname !== '/avatar' && !pathname.endsWith('/avatar');
}
