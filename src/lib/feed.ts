import { DEFAULT_AVATAR_FACE, loadFaces } from '@/lib/avatar-face';
import { t } from '@/i18n';
import { emailIsVerified } from '@/lib/account-gate';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import {
  feedPrivateIds,
  privateColumns,
  requirePrivateCounts,
  withFeedVisibility,
  type PrivateCounts,
} from '@/lib/feed-visibility';
import { removeUploadedObject } from '@/lib/photo-cleanup';
import { feedPhotoFields, mixFeed, type PhotoStage } from '@/lib/photo-rules';
import { preparePhotoJpeg, PhotoPrepareError } from '@/lib/prepare-photo';
import { publishStrippedObject, stripStoredExif } from '@/lib/strip-stored';
import { getSupabase } from '@/lib/supabase';
import { loadMyReactions } from '@/lib/reactions';
import { binUiEnabled, hideBinOnMissingSchema } from '@/lib/bin-schema';
import { selectPhotosWithSocialFallback, socialSchemaMissing } from '@/lib/social-schema';
import { PUBLIC_IMAGE_CACHE_SECONDS } from '@/lib/image-cache';
import { selectPrivateWithThresholdsFallback } from '@/lib/thresholds-schema';
import type { Thresholds } from '@/lib/thresholds';
import { canCastVote, applyCounters, type VoteValue } from '@/lib/votes';

export type FeedPhoto = {
  id: string;
  owner_id: string;
  storage_path: string;
  caption: string | null;
  stage: PhotoStage;
  likes_count: number;
  downs_count: number | null;
  stage_reached_at: string;
  expires_at: string | null;
  grace_until: string | null;
  created_at: string;
  username: string;
  avatar_url: string | null;
  /** Decision 24 roll face. Present only while avatarFacesEnabled. */
  avatar_face?: number;
  my_vote: VoteValue | null;
  /** Public wow count (decision 25). Present only when wowEnabled. */
  wow_count?: number;
  /** Public face counts (decision 27). Present only when reactionsEnabled. */
  reaction_counts?: Record<string, number>;
  /** The viewer's own face, read from their own reactions rows. */
  my_reaction?: number | null;
  /** Public bin timer (decision 23). Null outside the bin. Present only when recycleBinEnabled. */
  bin_entered_at?: string | null;
  bin_ends_at?: string | null;
  /** Owner only (decision 23): thresholds locked at upload. Null: the maxima apply. */
  thresholds?: Thresholds | null;
  /** Owner-only counts failed to load. Other cards in the feed stay up. */
  privateUnavailable?: boolean;
  /** Client-only sample card. Never stored or voted on the server. */
  demo?: boolean;
  localImage?: number;
};

type PhotoRow = Omit<FeedPhoto, 'username' | 'avatar_url' | 'avatar_face' | 'my_vote'>;

export async function loadFeed(userId: string): Promise<FeedPhoto[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const selectFeed = (fields: string) => {
    let q = supabase.from('photos').select(fields).is('deleted_at', null);
    // A photo in the bin is not in the public feed. It lives in the bin tab.
    if (binUiEnabled()) q = q.is('bin_entered_at', null);
    return q;
  };
  // M-8: one retry without wow_count / reaction_counts if the database does not have them yet.
  const readFeed = () =>
    selectPhotosWithSocialFallback(
      (fields) => selectFeed(fields).order('created_at', { ascending: false }).limit(40),
      (withoutSocial) => feedPhotoFields({ withoutSocial }),
    );
  let { data, error } = await readFeed();
  // L-21: the bin client went live before the bin migration. Hide the bin for the session and
  // read the feed once more without the bin columns and filter. Other errors are not retried.
  if (error && binUiEnabled() && hideBinOnMissingSchema(error)) ({ data, error } = await readFeed());
  if (error) throw error;

  const rows = (data ?? []) as unknown as PhotoRow[];
  const ownerIds = [...new Set(rows.map((row) => row.owner_id))];
  const profiles = new Map<string, { username: string; avatar_url: string | null }>();
  if (ownerIds.length > 0) {
    const { data: people, error: peopleError } = await supabase
      .from('profiles')
      .select('id, username, avatar_url')
      .in('id', ownerIds);
    if (peopleError) throw peopleError;
    for (const person of people ?? []) {
      const row = person as { id: string; username: string; avatar_url: string | null };
      profiles.set(row.id, { username: row.username, avatar_url: row.avatar_url });
    }
  }
  const faces = await loadFaces(ownerIds);

  const ids = rows.map((row) => row.id);
  const mine = new Map<string, VoteValue>();
  if (ids.length > 0) {
    const { data: votes, error: voteError } = await supabase
      .from('votes')
      .select('photo_id, value')
      .in('photo_id', ids);
    if (voteError) throw voteError;
    for (const vote of votes ?? []) {
      const row = vote as { photo_id: string; value: VoteValue };
      mine.set(row.photo_id, row.value);
    }
  }

  const myFaces =
    PRODUCT_CONFIG.reactionsEnabled && !socialSchemaMissing() ? await loadMyReactions(ids) : new Map<string, number>();

  const ownIds = feedPrivateIds(rows, userId);
  let ownPrivate = new Map<string, PrivateCounts>();
  let privateFailed = false;
  if (ownIds.length > 0) {
    const { data: owned, error: privateError } = await selectPrivateWithThresholdsFallback(
      (withoutThresholds) =>
        supabase
          .from('photo_private')
          .select(privateColumns({ withoutThresholds }))
          .in('photo_id', ownIds),
      PRODUCT_CONFIG.adjustableThresholdsEnabled,
    );
    try {
      ownPrivate = requirePrivateCounts(
        privateError,
        (owned ?? []) as unknown as { photo_id: string; downs_count: number; grace_until: string | null; thresholds?: unknown }[],
      );
    } catch {
      privateFailed = true;
    }
  }

  return mixFeed(rows).map((row) => {
    const hidden = ownPrivate.get(row.id);
    const visible = withFeedVisibility(userId, row, privateFailed ? undefined : hidden);
    const owned = row.owner_id === userId;
    return {
      ...row,
      ...visible,
      downs_count: privateFailed && owned ? null : visible.downs_count,
      grace_until: privateFailed && owned ? null : visible.grace_until,
      privateUnavailable: privateFailed && owned,
      username: profiles.get(row.owner_id)?.username ?? t('err.user_fallback'),
      avatar_url: profiles.get(row.owner_id)?.avatar_url ?? null,
      ...(faces.size > 0 ? { avatar_face: faces.get(row.owner_id) ?? DEFAULT_AVATAR_FACE } : {}),
      my_vote: mine.get(row.id) ?? null,
      my_reaction: myFaces.get(row.id) ?? null,
    };
  });
}

async function requireVerifiedEmail(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { data } = await supabase.auth.getSession();
  if (!emailIsVerified(data.session?.user.email_confirmed_at)) {
    throw new Error(t('err.email_unverified'));
  }
}

export async function castVote(
  photo: FeedPhoto,
  value: VoteValue,
  userId: string,
): Promise<FeedPhoto> {
  const blocked = canCastVote({
    voterId: userId,
    ownerId: photo.owner_id,
    stage: photo.stage,
    value,
  });
  if (blocked) throw new Error(blocked);
  await requireVerifiedEmail();

  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));

  const { error } = await supabase
    .from('votes')
    .upsert({ photo_id: photo.id, user_id: userId, value }, { onConflict: 'photo_id,user_id' });
  if (error) {
    const text = error.message.toLowerCase();
    if (text.includes('vote_own_photo')) throw new Error(t('err.vote_own'));
    if (text.includes('vote_down_closed')) throw new Error(t('err.vote_down_closed'));
    if (text.includes('email_unverified')) throw new Error(t('err.email_unverified'));
    throw new Error(t('err.vote_save'));
  }

  const counts = applyCounters(photo.likes_count, photo.downs_count ?? 0, photo.my_vote, value);
  return {
    ...photo,
    likes_count: counts.likes,
    downs_count: photo.downs_count === null ? null : counts.downs,
    my_vote: value,
  };
}

export async function clearVote(photo: FeedPhoto, userId: string): Promise<FeedPhoto> {
  await requireVerifiedEmail();
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { error } = await supabase
    .from('votes')
    .delete()
    .eq('photo_id', photo.id)
    .eq('user_id', userId);
  if (error) {
    if (error.message.toLowerCase().includes('email_unverified')) {
      throw new Error(t('err.email_unverified'));
    }
    throw new Error(t('err.vote_undo'));
  }
  const counts = applyCounters(photo.likes_count, photo.downs_count ?? 0, photo.my_vote, null);
  return {
    ...photo,
    likes_count: counts.likes,
    downs_count: photo.downs_count === null ? null : counts.downs,
    my_vote: null,
  };
}

export async function uploadPhoto(input: {
  userId: string;
  uri: string;
  caption: string;
}): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));

  await requireVerifiedEmail();
  const caption = input.caption.trim();
  if (caption.length > PRODUCT_CONFIG.captionMaxLength) throw new Error(t('err.caption_long'));

  let prepared: { uri: string; bytes: ArrayBuffer };
  try {
    prepared = await preparePhotoJpeg(input.uri);
  } catch (error) {
    if (error instanceof PhotoPrepareError) throw error;
    throw new Error(t('err.photo_prepare'));
  }

  const id = newPhotoId();
  let path = `${input.userId}/${id}.jpg`;
  if (PRODUCT_CONFIG.exifServerStripRequired) {
    const stagingPath = `${input.userId}/${id}.jpg`;
    const { error: uploadError } = await supabase.storage.from('upload-staging').upload(stagingPath, prepared.bytes, {
      contentType: 'image/jpeg',
      cacheControl: '0',
      upsert: false,
    });
    if (uploadError) throw new Error(t('err.photo_upload'));
    try {
      path = await publishStrippedObject('photos', input.userId, stagingPath);
    } catch (error) {
      await supabase.storage.from('upload-staging').remove([stagingPath]);
      if (error instanceof Error && error.message) throw error;
      throw new Error(t('err.exif_strip'));
    }
  } else {
    const { error: uploadError } = await supabase.storage
      .from('photos')
      .upload(path, prepared.bytes, {
        contentType: 'image/jpeg',
        cacheControl: String(PUBLIC_IMAGE_CACHE_SECONDS),
        upsert: false,
      });
    if (uploadError) throw new Error(t('err.photo_upload'));
  }

  const outcome = await insertPhotoRow(supabase, {
    owner_id: input.userId,
    storage_path: path,
    caption: caption || null,
  });
  if (outcome.kind === 'rejected') {
    // L-14. The server answered with an error, so no row points at the file. Remove it,
    // best-effort. This never throws, so the error below is the one the user sees.
    await removeUploadedObject('photos', path);
    const text = outcome.message.toLowerCase();
    if (text.includes('upload_daily_limit')) throw new Error(t('err.upload_daily_limit'));
    if (text.includes('upload_live_limit')) throw new Error(t('err.upload_live_limit'));
    if (text.includes('caption_too_long')) throw new Error(t('err.caption_long'));
    throw new Error(t('err.photo_save'));
  }
  if (outcome.kind === 'unknown') {
    // L-15. The answer was lost. The row may have been saved, so check before removing.
    const saved = await photoRowExists(supabase, path);
    if (saved === false) {
      await removeUploadedObject('photos', path);
      throw new Error(t('err.photo_save'));
    }
    // null: the check failed too. Keep the file; the orphan sweep handles a real orphan.
    if (saved === null) throw new Error(t('err.photo_save'));
  }
  if (!PRODUCT_CONFIG.exifServerStripRequired) await stripStoredExif('photos', path);
}

type InsertOutcome = { kind: 'saved' } | { kind: 'rejected'; message: string } | { kind: 'unknown' };

/**
 * L-19. 4xx statuses a gateway or proxy may send after the database already committed:
 * 408 Request Timeout and 425 Too Early. They do not prove the row is missing.
 */
export const UNKNOWN_4XX = [408, 425] as const;

/** L-15 / L-19. Which answers prove the insert did not happen. */
export function insertStatusOutcome(status: number): 'rejected' | 'unknown' {
  if ((UNKNOWN_4XX as readonly number[]).includes(status)) return 'unknown';
  return status >= 400 && status < 500 ? 'rejected' : 'unknown';
}

/**
 * L-15. Only an HTTP 4xx answer proves the row was not saved (except 408 and 425, L-19).
 * A thrown fetch, a status 0 (network), or a 5xx (a gateway may answer after the commit) is unknown.
 */
export async function insertPhotoRow(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  row: { owner_id: string; storage_path: string; caption: string | null },
): Promise<InsertOutcome> {
  try {
    const result = await supabase.from('photos').insert(row);
    if (!result.error) return { kind: 'saved' };
    const status = typeof result.status === 'number' ? result.status : 0;
    if (insertStatusOutcome(status) === 'rejected') {
      return { kind: 'rejected', message: result.error.message ?? '' };
    }
    return { kind: 'unknown' };
  } catch {
    return { kind: 'unknown' };
  }
}

/** true: a row has this path. false: the server answered that none does. null: could not tell. */
export async function photoRowExists(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  path: string,
): Promise<boolean | null> {
  try {
    const { data, error } = await supabase
      .from('photos')
      .select('id')
      .eq('storage_path', path)
      .limit(1);
    if (error) return null;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return null;
  }
}

export function photoUrl(path: string): string | null {
  const supabase = getSupabase();
  if (!supabase) return null;
  return supabase.storage.from('photos').getPublicUrl(path).data.publicUrl;
}

export async function loadOwnPhotos(userId: string): Promise<FeedPhoto[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await selectPhotosWithSocialFallback(
    (fields) =>
      supabase.from('photos').select(fields).eq('owner_id', userId).is('deleted_at', null).order('created_at', { ascending: false }),
    (withoutSocial) => feedPhotoFields({ withoutSocial }),
  );
  if (error) throw error;
  const rows = (data ?? []) as unknown as PhotoRow[];
  const ids = rows.map((row) => row.id);
  let ownPrivate = new Map<string, PrivateCounts>();
  if (ids.length > 0) {
    const { data: owned, error: privateError } = await selectPrivateWithThresholdsFallback(
      (withoutThresholds) =>
        supabase
          .from('photo_private')
          .select(privateColumns({ withoutThresholds }))
          .in('photo_id', ids),
      PRODUCT_CONFIG.adjustableThresholdsEnabled,
    );
    ownPrivate = requirePrivateCounts(
      privateError,
      (owned ?? []) as unknown as { photo_id: string; downs_count: number; grace_until: string | null; thresholds?: unknown }[],
    );
  }
  return rows.map((row) => {
    const hidden = ownPrivate.get(row.id);
    return {
      ...row,
      likes_count: row.likes_count ?? 0,
      downs_count: hidden?.downs_count ?? 0,
      grace_until: hidden?.grace_until ?? null,
      thresholds: hidden?.thresholds ?? null,
      username: '',
      avatar_url: null,
      my_vote: null,
    };
  });
}

function newPhotoId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
