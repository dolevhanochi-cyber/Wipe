import { loadFaces } from '@/lib/avatar-face';
import { t } from '@/i18n';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import type { FeedPhoto } from '@/lib/feed';
import { binUiEnabled, hideBinOnMissingSchema } from '@/lib/bin-schema';
import { feedPhotoFields } from '@/lib/photo-rules';
import { parseThresholds, thresholdsOrMax } from '@/lib/thresholds';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { selectPhotosWithSocialFallback } from '@/lib/social-schema';
import { getSupabase } from '@/lib/supabase';
import { swipeDecision } from '@/lib/swipe';
import { selectPrivateWithThresholdsFallback, thresholdsColumnMissing } from '@/lib/thresholds-schema';

/**
 * Decision 23 (spec 3, 11.15). The bin is two public columns on photos (bin_entered_at,
 * bin_ends_at). R, likes in the bin, wows in the bin and the frozen downs are owner-only,
 * in photo_private. Entering, returning and deleting are the stage job (not built here).
 */

export type BinPhoto = FeedPhoto & { bin_entered_at: string; bin_ends_at: string };


/** Right past 35% of the width rescues (a like). Left past it only skips. Never a wipe down. */
export function binSwipeAction(dx: number, cardWidth: number): 'rescue' | 'skip' | null {
  const decision = swipeDecision(dx, cardWidth);
  if (decision === 'like') return 'rescue';
  if (decision === 'down') return 'skip';
  return null;
}

export function isInBin(photo: Pick<FeedPhoto, 'bin_entered_at'>): boolean {
  return Boolean(photo.bin_entered_at);
}

/**
 * The photo with the least time left comes first (spec 3, item 8).
 * Drops own photos, photos the viewer already liked, and anything not in the bin.
 * A photo the viewer voted down before the bin stays: switching to like is a rescue.
 */
export function binDeck(photos: FeedPhoto[], viewerId: string, skipped: ReadonlySet<string> = new Set()): BinPhoto[] {
  return photos
    .filter(
      (photo): photo is BinPhoto =>
        Boolean(photo.bin_entered_at && photo.bin_ends_at) &&
        photo.owner_id !== viewerId &&
        photo.my_vote !== 'like' &&
        !skipped.has(photo.id),
    )
    .sort((a, b) => new Date(a.bin_ends_at).getTime() - new Date(b.bin_ends_at).getTime());
}

/** Whole hours since the photo went into the bin, at least 1. */
export function hoursInBin(enteredAt: string, nowMs: number): number {
  const ms = nowMs - new Date(enteredAt).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 1;
  return Math.max(1, Math.floor(ms / 3600000));
}

export type BinProgress = {
  /** New likes in the bin plus capped bin wows. The owner's x in "x / R". */
  likesInBin: number;
  goal: number;
  missing: number;
  ratio: number;
};

/**
 * Spec 3 item 4 and 11.17: R new likes in the bin. A wow given in the bin counts as 1,
 * and the wow part is capped at floor(wow_max_share * R). Owner display only.
 */
export function binProgress(input: {
  likes: number;
  likesAtEntry: number;
  binWows: number;
  goal: number;
}): BinProgress {
  const goal = Math.max(1, Math.floor(input.goal));
  const fresh = Math.max(0, Math.floor(input.likes) - Math.max(0, Math.floor(input.likesAtEntry)));
  const wowPart = Math.min(
    Math.max(0, Math.floor(input.binWows)) * PRODUCT_CONFIG.wowValueInBin,
    Math.floor(PRODUCT_CONFIG.wowMaxShare * goal),
  );
  const likesInBin = Math.min(fresh + wowPart, goal);
  return { likesInBin, goal, missing: goal - likesInBin, ratio: likesInBin / goal };
}

export type OwnBinPhoto = {
  photo: BinPhoto;
  progress: BinProgress;
  /** Wipe downs from before the bin. Frozen. */
  frozenDowns: number;
};

type PhotoRow = Omit<FeedPhoto, 'username' | 'avatar_url' | 'avatar_face' | 'my_vote'>;

function faceOf(names: Map<string, { avatar_face?: number }>, ownerId: string): { avatar_face?: number } {
  const face = names.get(ownerId)?.avatar_face;
  return face === undefined ? {} : { avatar_face: face };
}

async function ownersOf(rows: PhotoRow[]) {
  const supabase = getSupabase();
  const names = new Map<string, { username: string; avatar_url: string | null; avatar_face?: number }>();
  const ids = [...new Set(rows.map((row) => row.owner_id))];
  if (!supabase || ids.length === 0) return names;
  const { data, error } = await supabase.from('profiles').select('id, username, avatar_url').in('id', ids);
  if (error) throw error;
  for (const person of data ?? []) {
    const row = person as { id: string; username: string; avatar_url: string | null };
    names.set(row.id, { username: row.username, avatar_url: row.avatar_url });
  }
  const faces = await loadFaces(ids);
  for (const [id, face] of faces) {
    const known = names.get(id);
    if (known) known.avatar_face = face;
  }
  return names;
}

/** The bin tab for everyone else: public columns only. The database hides R and the progress. */
export async function loadBinFeed(userId: string): Promise<BinPhoto[]> {
  if (!binUiEnabled()) return [];
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  // M-8 fallback for wow/reactions (one retry), L-21 for the bin columns themselves.
  const { data, error } = await selectPhotosWithSocialFallback(
    (fields) =>
      supabase
        .from('photos')
        .select(fields)
        .is('deleted_at', null)
        .not('bin_entered_at', 'is', null)
        .neq('owner_id', userId)
        .order('bin_ends_at', { ascending: true })
        .limit(40),
    (withoutSocial) => feedPhotoFields({ withoutSocial }),
  );
  // L-21: the bin columns are missing. Hide the bin for the session. There is nothing to retry.
  if (error && hideBinOnMissingSchema(error)) return [];
  if (error) throw error;
  const rows = (data ?? []) as unknown as PhotoRow[];
  const names = await ownersOf(rows);
  const mine = new Map<string, 'like' | 'down'>();
  if (rows.length > 0) {
    const { data: votes, error: voteError } = await supabase
      .from('votes')
      .select('photo_id, value')
      .in('photo_id', rows.map((row) => row.id));
    if (voteError) throw voteError;
    for (const vote of votes ?? []) {
      const row = vote as { photo_id: string; value: 'like' | 'down' };
      mine.set(row.photo_id, row.value);
    }
  }
  const photos: FeedPhoto[] = rows.map((row) => ({
    ...row,
    downs_count: null,
    grace_until: null,
    username: names.get(row.owner_id)?.username ?? t('err.user_fallback'),
    avatar_url: names.get(row.owner_id)?.avatar_url ?? null,
    ...faceOf(names, row.owner_id),
    my_vote: mine.get(row.id) ?? null,
  }));
  return binDeck(photos, userId);
}

/** R for the owner's display: bin_return_goal, else the locked R, else the legacy maximum. */
export function binReturnGoal(binReturnGoalValue: number | null, thresholds: unknown): number {
  if (binReturnGoalValue !== null && binReturnGoalValue > 0) return binReturnGoalValue;
  return thresholdsOrMax(parseThresholds(thresholds)).r;
}

/** The owner's own bin photos with their private numbers. RLS returns photo_private only to the owner. */
export async function loadOwnBin(userId: string): Promise<OwnBinPhoto[]> {
  if (!binUiEnabled()) return [];
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { data, error } = await selectPhotosWithSocialFallback(
    (fields) =>
      supabase
        .from('photos')
        .select(fields)
        .eq('owner_id', userId)
        .is('deleted_at', null)
        .not('bin_entered_at', 'is', null)
        .order('bin_ends_at', { ascending: true }),
    (withoutSocial) => feedPhotoFields({ withoutSocial }),
  );
  if (error && hideBinOnMissingSchema(error)) return [];
  if (error) throw error;
  const rows = (data ?? []) as unknown as PhotoRow[];
  if (rows.length === 0) return [];
  const names = await ownersOf(rows);
  const { data: hidden, error: hiddenError } = await selectPrivateWithThresholdsFallback(
    (withoutThresholds) =>
      supabase
        .from('photo_private')
        .select(
          !withoutThresholds && !thresholdsColumnMissing() && PRODUCT_CONFIG.adjustableThresholdsEnabled
            ? 'photo_id, downs_count, likes_at_bin_entry, bin_return_goal, bin_wows, thresholds'
            : 'photo_id, downs_count, likes_at_bin_entry, bin_return_goal, bin_wows',
        )
        .in('photo_id', rows.map((row) => row.id)),
    PRODUCT_CONFIG.adjustableThresholdsEnabled,
  );
  // L-21: the private bin columns (likes_at_bin_entry, bin_return_goal, bin_wows) are missing too.
  if (hiddenError && hideBinOnMissingSchema(hiddenError)) return [];
  if (hiddenError) throw new Error(t('err.private_counts'));
  const secret = new Map<
    string,
    {
      downs_count: number;
      likes_at_bin_entry: number | null;
      bin_return_goal: number | null;
      bin_wows: number;
      thresholds?: unknown;
    }
  >();
  for (const row of hidden ?? []) {
    const item = row as unknown as {
      photo_id: string;
      downs_count: number;
      likes_at_bin_entry: number | null;
      bin_return_goal: number | null;
      bin_wows: number;
      thresholds?: unknown;
    };
    secret.set(item.photo_id, item);
  }
  return rows.map((row) => {
    const own = secret.get(row.id);
    const photo = {
      ...row,
      downs_count: own?.downs_count ?? 0,
      grace_until: null,
      username: names.get(row.owner_id)?.username ?? t('err.user_fallback'),
      avatar_url: names.get(row.owner_id)?.avatar_url ?? null,
      ...faceOf(names, row.owner_id),
      my_vote: null,
    } as BinPhoto;
    return {
      photo,
      frozenDowns: own?.downs_count ?? 0,
      progress: binProgress({
        likes: row.likes_count,
        likesAtEntry: own?.likes_at_bin_entry ?? row.likes_count,
        binWows: own?.bin_wows ?? 0,
        // R set at bin entry, else the R locked at upload (decision 23), else the maximum.
        goal: binReturnGoal(own?.bin_return_goal ?? null, own?.thresholds),
      }),
    };
  });
}

/** Share text and link for "ask for help". The link is the app address; there is no photo page yet. */
export function helpShareMessage(origin: string): { text: string; url: string } {
  return { text: t('bin.help_share'), url: origin };
}
