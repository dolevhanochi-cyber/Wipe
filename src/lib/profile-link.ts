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
