import { t } from '@/i18n';

export function adminBadgeLabel(isAdmin: boolean): string | null {
  return isAdmin ? t('common.admin_badge') : null;
}

/** Non-admins never see the screen. Unknown waits for the is_admin() read. */
export function adminScreenGate(state: {
  signedIn: boolean;
  adminKnown: boolean;
  isAdmin: boolean;
}): 'loading' | 'redirect' | 'show' {
  if (!state.signedIn) return 'redirect';
  if (!state.adminKnown) return 'loading';
  if (!state.isAdmin) return 'redirect';
  return 'show';
}
