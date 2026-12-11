/**
 * F01/F02 (usability review 11.12): the "check your email" screen and resend.
 * How email confirmation is run (own SMTP, or confirmation off) is still open with Dolev
 * (decision 64), so the screen and the resend stay behind emailCheckScreenEnabled=false.
 * Nothing here changes whether confirmation is required.
 */
import { getAuthRedirect } from '@/lib/linking';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';
import { mapAuthError } from '@/lib/auth-errors';

export const RESEND_COOLDOWN_SECONDS = 60;

export function emailCheckEnabled(flag: boolean = PRODUCT_CONFIG.emailCheckScreenEnabled): boolean {
  return flag === true;
}

/** Seconds until another resend is allowed. 0 = now. */
export function resendWaitSeconds(lastSentMs: number | null, nowMs: number): number {
  if (lastSentMs === null) return 0;
  const left = Math.ceil((lastSentMs + RESEND_COOLDOWN_SECONDS * 1000 - nowMs) / 1000);
  return Math.max(0, Math.min(RESEND_COOLDOWN_SECONDS, left));
}

/** One resend of the sign-up confirmation link. Errors come back as user words. */
export async function resendConfirmation(email: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!emailCheckEnabled()) return { ok: false, message: mapAuthError(new Error('disabled')) };
  const supabase = getSupabase();
  if (!supabase) return { ok: false, message: mapAuthError(new Error('missing config')) };
  try {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: getAuthRedirect('/') },
    });
    if (error) return { ok: false, message: mapAuthError(error) };
    return { ok: true };
  } catch (error) {
    return { ok: false, message: mapAuthError(error) };
  }
}
