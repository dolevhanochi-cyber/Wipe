import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import {
  mixFeed,
  photoDetailVisibility,
  PUBLIC_PHOTO_FIELDS,
  type PhotoStage,
} from '@/lib/photo-rules';
import { preparePhotoJpeg, PhotoPrepareError } from '@/lib/prepare-photo';
import { getSupabase } from '@/lib/supabase';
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
  my_vote: VoteValue | null;
};

type PhotoRow = Omit<FeedPhoto, 'username' | 'avatar_url' | 'my_vote'>;

export async function loadFeed(userId: string): Promise<FeedPhoto[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('photos')
    .select(PUBLIC_PHOTO_FIELDS.join(', '))
    .is('deleted_at', null)
    .neq('owner_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);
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

  const ownPrivate = new Map<string, { downs_count: number; grace_until: string | null }>();
  const ownIds = rows
    .filter((row) => photoDetailVisibility(userId, row.owner_id).showDowns)
    .map((row) => row.id);
  if (ownIds.length > 0) {
    const { data: owned, error: privateError } = await supabase
      .from('photo_private')
      .select('photo_id, downs_count, grace_until')
      .in('photo_id', ownIds);
    // The private table arrives with 20261204170300. Until then the feed still loads.
    if (privateError) {
      if (!isMissingRelation(privateError)) throw privateError;
    } else {
      for (const count of owned ?? []) {
        const row = count as {
          photo_id: string;
          downs_count: number;
          grace_until: string | null;
        };
        ownPrivate.set(row.photo_id, {
          downs_count: row.downs_count,
          grace_until: row.grace_until,
        });
      }
    }
  }

  return mixFeed(rows).map((row) => {
    const owner = photoDetailVisibility(userId, row.owner_id);
    const hidden = ownPrivate.get(row.id);
    return {
      ...row,
      likes_count: row.likes_count ?? 0,
      downs_count: owner.showDowns ? (hidden?.downs_count ?? 0) : null,
      grace_until: owner.showDanger ? (hidden?.grace_until ?? null) : null,
      username: profiles.get(row.owner_id)?.username ?? 'משתמש',
      avatar_url: profiles.get(row.owner_id)?.avatar_url ?? null,
      my_vote: mine.get(row.id) ?? null,
    };
  });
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

  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));

  const { error } = await supabase
    .from('votes')
    .upsert({ photo_id: photo.id, user_id: userId, value }, { onConflict: 'photo_id,user_id' });
  if (error) {
    const text = error.message.toLowerCase();
    if (text.includes('vote_own_photo')) throw new Error('אי אפשר להצביע על תמונה של עצמך');
    if (text.includes('vote_down_closed')) throw new Error('בתמונה הזו אפשר רק wipe up');
    throw new Error('לא הצלחנו לשמור את ההצבעה. נסו שוב.');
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
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { error } = await supabase
    .from('votes')
    .delete()
    .eq('photo_id', photo.id)
    .eq('user_id', userId);
  if (error) throw new Error('לא הצלחנו לבטל את ההצבעה. נסו שוב.');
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

  const caption = input.caption.trim();
  if (caption.length > 200) throw new Error('הכיתוב יכול להכיל עד 200 תווים');

  let prepared: { uri: string; bytes: ArrayBuffer };
  try {
    prepared = await preparePhotoJpeg(input.uri);
  } catch (error) {
    if (error instanceof PhotoPrepareError) throw error;
    throw new Error('לא הצלחנו להכין את התמונה. נסו תמונה אחרת.');
  }

  const id = newPhotoId();
  const path = `${input.userId}/${id}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from('photos')
    .upload(path, prepared.bytes, {
      contentType: 'image/jpeg',
      upsert: false,
    });
  if (uploadError) throw new Error('לא הצלחנו להעלות את התמונה. נסו שוב.');

  const { error: insertError } = await supabase.from('photos').insert({
    owner_id: input.userId,
    storage_path: path,
    caption: caption || null,
  });
  if (insertError) {
    await supabase.storage.from('photos').remove([path]);
    throw new Error('לא הצלחנו לשמור את התמונה. נסו שוב.');
  }
}

export function photoUrl(path: string): string | null {
  const supabase = getSupabase();
  if (!supabase) return null;
  return supabase.storage.from('photos').getPublicUrl(path).data.publicUrl;
}

function isMissingRelation(error: { message?: string; code?: string }): boolean {
  const text = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  return (
    text.includes('pgrst205') ||
    text.includes('schema cache') ||
    text.includes('does not exist') ||
    text.includes('photo_private')
  );
}

export async function loadOwnPhotos(userId: string): Promise<FeedPhoto[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('photos')
    .select(PUBLIC_PHOTO_FIELDS.join(', '))
    .eq('owner_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as unknown as PhotoRow[];
  const ids = rows.map((row) => row.id);
  const ownPrivate = new Map<string, { downs_count: number; grace_until: string | null }>();
  if (ids.length > 0) {
    const { data: owned, error: privateError } = await supabase
      .from('photo_private')
      .select('photo_id, downs_count, grace_until')
      .in('photo_id', ids);
    if (!privateError) {
      for (const count of owned ?? []) {
        const row = count as {
          photo_id: string;
          downs_count: number;
          grace_until: string | null;
        };
        ownPrivate.set(row.photo_id, row);
      }
    }
  }
  return rows.map((row) => {
    const hidden = ownPrivate.get(row.id);
    return {
      ...row,
      likes_count: row.likes_count ?? 0,
      downs_count: hidden?.downs_count ?? 0,
      grace_until: hidden?.grace_until ?? null,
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
