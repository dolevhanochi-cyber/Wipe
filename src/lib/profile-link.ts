import { getAuthRedirect } from '@/lib/linking';

/** The public link to a profile, on this site. */
export function profileLink(username: string): string {
  return getAuthRedirect(`/u/${encodeURIComponent(username)}`);
}

/** Copies text on the web. False when there is no clipboard or it refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * v7.8a item 2 (handoff-other-profile section 8): where a name or face opens. My own goes to /profile;
 * anyone else to /u/<username> (which also sends my own name, in any case, to /profile).
 */
export function profileHref(username: string, ownerId?: string | null, viewerId?: string | null): string {
  if (ownerId && viewerId && ownerId === viewerId) return '/profile';
  return `/u/${encodeURIComponent(username)}`;
}
