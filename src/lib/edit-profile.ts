/**
 * v7.7 item 63 (decisions 42, 50, 51; spec 11.26; audit row 20): edit profile.
 * The username is permanent; the display name (optional, up to 30, Hebrew or English) changes
 * once every 7 days. The server enforces both in guard_profile_account()
 * (20261205110000_open_beta_account.sql); this file asks first so the screen can explain.
 * The bio (decision 68) lives in src/lib/bio.ts and is saved from the same screen.
 */
import { t } from '@/i18n';
import { displayNameChangeAllowed } from '@/lib/account-gate';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';
import { validateDisplayName } from '@/lib/validation';

const DAY_MS = 24 * 60 * 60 * 1000;

export type OwnNames = { displayName: string | null; changedAt: string | null };

export function profileEditEnabled(flag: boolean = PRODUCT_CONFIG.profileEditEnabled): boolean {
  return flag === true;
}

/** Whole days until the next change is allowed; 0 when it is allowed now. */
export function displayNameDaysLeft(changedAt: string | null | undefined, nowMs: number): number {
  if (displayNameChangeAllowed(changedAt, nowMs)) return 0;
  const at = new Date(changedAt as string).getTime();
  const until = at + PRODUCT_CONFIG.displayNameChangeIntervalDays * DAY_MS;
  return Math.max(1, Math.ceil((until - nowMs) / DAY_MS));
}

/** Empty or spaces only: no display name (the username is shown). */
export function cleanDisplayName(value: string): string | null {
  const name = value.trim();
  return name.length > 0 ? name : null;
}

export function shownName(displayName: string | null | undefined, username: string): string {
  const name = displayName?.trim();
  return name ? name : username;
}

export async function loadOwnNames(userId: string): Promise<OwnNames> {
  if (!profileEditEnabled()) throw new Error('profile_edit_disabled');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, display_name_changed_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as { display_name?: string | null; display_name_changed_at?: string | null };
  return { displayName: row.display_name ?? null, changedAt: row.display_name_changed_at ?? null };
}

export function displayNameErrorMessage(error: unknown): string {
  const text = `${(error as { code?: string })?.code ?? ''} ${(error as { message?: string })?.message ?? String(error)}`.toLowerCase();
  if (text.includes('display_name_too_soon')) return t('err.display_name_too_soon');
  if (text.includes('display_name_long')) return t('err.display_name_long');
  return t('err.generic');
}

/**
 * Saves the display name. Only display_name is sent: the username column is never part of
 * the update, and display_name_changed_at is set by the server.
 */
export async function saveDisplayName(
  userId: string,
  value: string,
  current: OwnNames,
  nowMs: number = Date.now(),
): Promise<{ ok: true; displayName: string | null } | { ok: false; message: string }> {
  if (!profileEditEnabled()) return { ok: false, message: t('err.generic') };
  const invalid = validateDisplayName(value);
  if (invalid) return { ok: false, message: invalid };
  const next = cleanDisplayName(value);
  if (next === (current.displayName?.trim() || null)) return { ok: true, displayName: next };
  if (!displayNameChangeAllowed(current.changedAt, nowMs)) {
    return { ok: false, message: t('profile.display_name_change_wait', { n: displayNameDaysLeft(current.changedAt, nowMs) }) };
  }
  const supabase = getSupabase();
  if (!supabase) return { ok: false, message: t('err.generic') };
  const { error } = await supabase.from('profiles').update({ display_name: next }).eq('id', userId);
  if (error) return { ok: false, message: displayNameErrorMessage(error) };
  return { ok: true, displayName: next };
}
