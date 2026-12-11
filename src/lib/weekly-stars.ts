/**
 * Weekly stars (feature 5, spec 11.4). The boards are ranked on the server by this week's likes
 * only (supabase/migrations/20261212150000_weekly_stars.sql). Nothing here ranks, counts or
 * reads a wipe down; the client only shows what the server returns.
 */
import { DEFAULT_AVATAR_FACE, loadFaces } from '@/lib/avatar-face';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

export type StarPhoto = {
  photoId: string;
  rank: number;
  likes: number;
  ownerId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Decision 24 roll face, attached only while avatarFacesEnabled. */
  avatarFace?: number;
  storagePath: string;
};

export type StarCreator = {
  ownerId: string;
  rank: number;
  likes: number;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Decision 24 roll face, attached only while avatarFacesEnabled. */
  avatarFace?: number;
};

export type MyStarRank = {
  resetsAt: string | null;
  topN: number;
  photoId: string | null;
  photoRank: number | null;
  photoLikes: number;
  photoToTop: number;
  creatorRank: number | null;
  creatorLikes: number;
  creatorToTop: number;
};

export type WeeklyStars = {
  photos: StarPhoto[];
  creators: StarCreator[];
  me: MyStarRank | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function int(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function toStarPhotos(rows: unknown): StarPhoto[] {
  if (!Array.isArray(rows)) return [];
  const out: StarPhoto[] = [];
  for (const raw of rows as Record<string, unknown>[]) {
    const photoId = text(raw?.photo_id);
    const ownerId = text(raw?.owner_id);
    const storagePath = text(raw?.storage_path);
    const rank = int(raw?.rank);
    if (!photoId || !ownerId || !storagePath || rank === null || rank < 1) continue;
    out.push({
      photoId,
      rank,
      likes: Math.max(int(raw.likes_week) ?? 0, 0),
      ownerId,
      username: text(raw.username) ?? '',
      displayName: text(raw.display_name),
      avatarUrl: text(raw.avatar_url),
      storagePath,
    });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export function toStarCreators(rows: unknown): StarCreator[] {
  if (!Array.isArray(rows)) return [];
  const out: StarCreator[] = [];
  for (const raw of rows as Record<string, unknown>[]) {
    const ownerId = text(raw?.owner_id);
    const rank = int(raw?.rank);
    if (!ownerId || rank === null || rank < 1) continue;
    out.push({
      ownerId,
      rank,
      likes: Math.max(int(raw.likes_week) ?? 0, 0),
      username: text(raw.username) ?? '',
      displayName: text(raw.display_name),
      avatarUrl: text(raw.avatar_url),
    });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export function toMyRank(data: unknown): MyStarRank | null {
  const raw = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== 'object') return null;
  return {
    resetsAt: text(raw.resets_at),
    topN: int(raw.top_n) ?? PRODUCT_CONFIG.weeklyTopN,
    photoId: text(raw.photo_id),
    photoRank: int(raw.photo_rank),
    photoLikes: Math.max(int(raw.photo_likes) ?? 0, 0),
    photoToTop: Math.max(int(raw.photo_to_top) ?? 0, 0),
    creatorRank: int(raw.creator_rank),
    creatorLikes: Math.max(int(raw.creator_likes) ?? 0, 0),
    creatorToTop: Math.max(int(raw.creator_to_top) ?? 0, 0),
  };
}

/**
 * Whole days until the next reset, at least 1. The server's resets_at wins; without it, the next
 * reset day at 00:00 on the device clock (the reset is 00:00 Israel time on the server).
 */
export function daysUntilReset(now: Date, resetsAt?: string | null, resetDow = PRODUCT_CONFIG.weeklyResetDow): number {
  if (resetsAt) {
    const at = Date.parse(resetsAt);
    if (Number.isFinite(at)) return Math.min(Math.max(Math.ceil((at - now.getTime()) / DAY_MS), 1), 7);
  }
  const diff = (resetDow - now.getDay() + 7) % 7;
  return diff === 0 ? 7 : diff;
}

/** Splits the photo board into the hero (#1), the next photos, and the creators shown. */
export function starSections(stars: WeeklyStars, shown = 3) {
  const [hero, ...rest] = stars.photos;
  return {
    hero: hero ?? null,
    topPhotos: rest.slice(0, shown),
    topCreators: stars.creators.slice(0, shown),
  };
}

/** Puts each owner's face on the board rows. An empty map (faces off, or a failed read) changes nothing. */
export function withStarFaces(stars: WeeklyStars, faces: ReadonlyMap<string, number>): WeeklyStars {
  if (faces.size === 0) return stars;
  const face = (ownerId: string) => faces.get(ownerId) ?? DEFAULT_AVATAR_FACE;
  return {
    ...stars,
    photos: stars.photos.map((row) => ({ ...row, avatarFace: face(row.ownerId) })),
    creators: stars.creators.map((row) => ({ ...row, avatarFace: face(row.ownerId) })),
  };
}

export function emptyWeeklyStars(): WeeklyStars {
  return { photos: [], creators: [], me: null };
}

/** Flag off, or no server: the empty week. A failing board is reported to the caller. */
export async function loadWeeklyStars(limit = 30): Promise<WeeklyStars> {
  if (!PRODUCT_CONFIG.weeklyStarsEnabled) return emptyWeeklyStars();
  const supabase = getSupabase();
  if (!supabase) return emptyWeeklyStars();
  const [photos, creators, me] = await Promise.all([
    supabase.rpc('weekly_stars_photos', { limit_count: limit }),
    supabase.rpc('weekly_stars_creators', { limit_count: limit }),
    supabase.rpc('weekly_stars_me'),
  ]);
  if (photos.error) throw photos.error;
  if (creators.error) throw creators.error;
  if (me.error) throw me.error;
  const board = { photos: toStarPhotos(photos.data), creators: toStarCreators(creators.data), me: toMyRank(me.data) };
  return withStarFaces(board, await loadFaces([...board.photos, ...board.creators].map((row) => row.ownerId)));
}

/** Closed weeks this user was the #1 creator. Flag off or any failure: 0 (no crown). */
export async function loadStarWeeks(userId: string): Promise<number> {
  if (!PRODUCT_CONFIG.weeklyStarsEnabled) return 0;
  const supabase = getSupabase();
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('star_weeks', { target: userId });
  if (error) return 0;
  return Math.max(int(data) ?? 0, 0);
}

/** Compact like counts for the cards (4.8K), as in the approved stars screen. */
export function compactLikes(n: number): string {
  if (n < 1000) return String(n);
  const value = n >= 10000 ? Math.round(n / 1000) : Math.round(n / 100) / 10;
  return `${value}K`;
}

/** Full counts with thousands separators (2,418), as on the hero. */
export function fullLikes(n: number): string {
  return String(Math.max(Math.trunc(n), 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
