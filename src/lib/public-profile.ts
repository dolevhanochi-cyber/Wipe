import { avatarFacesEnabled } from '@/lib/avatar-face';
import { bioEnabled } from '@/lib/bio';
import { binUiEnabled } from '@/lib/bin-schema';
import type { FeedPhoto } from '@/lib/feed';
import { getSupabase } from '@/lib/supabase';

export type PublicPerson = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url?: string | null;
  avatar_face?: number;
  is_admin?: boolean;
  bio?: string | null;
};

/** Columns on the production schema (through admin_badge_and_reports). No display_name yet. */
export const PROFILE_COLUMNS_LIVE = 'id, username, avatar_url, is_admin';
/** display_name arrives with 20261205110000_open_beta_account, which is not applied. */
export const PROFILE_COLUMNS_FULL = 'id, username, avatar_url, is_admin, display_name';

/** v7.8a: the face (62) and the bio (68) join only with their flags, so an unapplied column is never asked for. */
export function profileColumnsFull(): string {
  let columns = PROFILE_COLUMNS_FULL;
  if (avatarFacesEnabled()) columns += ', avatar_face';
  if (bioEnabled()) columns += ', bio';
  return columns;
}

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

/** v7.8a item 2: usernames are unique ignoring case; ilike with \, % and _ escaped is an exact match. */
export function exactIlike(username: string): string {
  return username.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function sameUsername(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export type PublicProfileResult =
  | { status: 'found'; person: PublicPerson }
  | { status: 'missing' }
  | { status: 'error'; message: string };

type Row = Omit<PublicPerson, 'display_name'> & { display_name?: string | null };

function personFrom(row: Row): PublicPerson {
  const person: PublicPerson = { id: row.id, username: row.username, display_name: row.display_name ?? null };
  if (row.avatar_url !== undefined) person.avatar_url = row.avatar_url;
  if (row.avatar_face !== undefined) person.avatar_face = row.avatar_face;
  if (row.is_admin !== undefined) person.is_admin = row.is_admin;
  if (row.bio !== undefined) person.bio = row.bio;
  return person;
}

/**
 * Loads a public profile on either schema, ignoring case. A missing column is retried with the
 * live column list. Any other error stays an error, so the screen does not pretend the person is
 * unavailable. Blocked pairs and accounts in deletion are already hidden by profiles_select_public.
 */
export async function loadPublicProfile(username: string): Promise<PublicProfileResult> {
  const supabase = getSupabase();
  if (!supabase) return { status: 'error', message: 'missing config' };
  const pattern = exactIlike(username);
  const read = (columns: string) =>
    supabase.from('profiles').select(columns).ilike('username', pattern).maybeSingle();
  const full = await read(profileColumnsFull());
  const result = full.error && isMissingColumn(full.error) ? await read(PROFILE_COLUMNS_LIVE) : full;
  if (result.error) return { status: 'error', message: result.error.message };
  if (!result.data) return { status: 'missing' };
  return { status: 'found', person: personFrom(result.data as unknown as Row) };
}

export const PUBLIC_GALLERY_COLUMNS = 'id, owner_id, storage_path, caption, stage, likes_count, stage_reached_at, expires_at, created_at';

/** Spec 11.7: silver and up, plus the live new photos (a new photo past its clock is not live). */
export function inPublicGallery(photo: Pick<FeedPhoto, 'stage' | 'expires_at'>, nowMs: number): boolean {
  if (photo.stage !== 'new') return true;
  if (!photo.expires_at) return true;
  return new Date(photo.expires_at).getTime() > nowMs;
}

/**
 * Someone else's gallery (handoff-other-profile section 3): photo_public, newest first. With the bin on,
 * photos with bin_entered_at is null (photo_public has no bin column). No downs column is ever read.
 */
export async function loadPublicGallery(ownerId: string, nowMs: number = Date.now()): Promise<FeedPhoto[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const query = binUiEnabled()
    ? supabase.from('photos').select(PUBLIC_GALLERY_COLUMNS).eq('owner_id', ownerId).is('deleted_at', null).is('bin_entered_at', null)
    : supabase.from('photo_public').select(PUBLIC_GALLERY_COLUMNS).eq('owner_id', ownerId);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as unknown as Omit<FeedPhoto, 'username' | 'avatar_url' | 'my_vote'>[];
  return rows
    .filter((row) => inPublicGallery(row, nowMs))
    .map((row) => ({ ...row, likes_count: row.likes_count ?? 0, downs_count: null, username: '', avatar_url: null, my_vote: null }) as FeedPhoto);
}
