import { getSupabase } from '@/lib/supabase';

export type PublicPerson = {
  id: string;
  username: string;
  display_name: string | null;
};

/** Columns on the production schema (through admin_badge_and_reports). No display_name yet. */
export const PROFILE_COLUMNS_LIVE = 'id, username';
/** display_name arrives with 20261205110000_open_beta_account, which is not applied. */
export const PROFILE_COLUMNS_FULL = 'id, username, display_name';

type QueryError = { code?: string; message?: string; details?: string } | null;

export function isMissingColumn(error: QueryError): boolean {
  const text = `${error?.code ?? ''} ${error?.message ?? ''} ${error?.details ?? ''}`.toLowerCase();
  return (
    text.includes('42703') ||
    text.includes('pgrst204') ||
    (text.includes('column') && text.includes('does not exist')) ||
    text.includes('schema cache')
  );
}

export type PublicProfileResult =
  | { status: 'found'; person: PublicPerson }
  | { status: 'missing' }
  | { status: 'error'; message: string };

function personFrom(row: { id: string; username: string; display_name?: string | null }): PublicPerson {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name ?? null,
  };
}

/**
 * Loads a public profile on either schema. A missing column is retried with the
 * live column list. Any other error stays an error, so the screen does not
 * pretend the person is unavailable.
 */
export async function loadPublicProfile(username: string): Promise<PublicProfileResult> {
  const supabase = getSupabase();
  if (!supabase) return { status: 'error', message: 'missing config' };
  const full = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS_FULL)
    .eq('username', username)
    .maybeSingle();
  const result = full.error && isMissingColumn(full.error)
    ? await supabase.from('profiles').select(PROFILE_COLUMNS_LIVE).eq('username', username).maybeSingle()
    : full;
  if (result.error) return { status: 'error', message: result.error.message };
  if (!result.data) return { status: 'missing' };
  return { status: 'found', person: personFrom(result.data as PublicPerson) };
}
