import type { FeedPhoto } from '@/lib/feed';
import type { VoteValue } from '@/lib/votes';

/** Turn this off later without deleting anyone's photos. */
export const DEMO_DECK_ENABLED = true;

const DEMO_OWNER = 'demo';

const scenes = [
  { id: 'demo-sea', image: require('@/assets/brand/demo/demo-sea.webp') },
  { id: 'demo-peak', image: require('@/assets/brand/demo/demo-peak.webp') },
  { id: 'demo-cup', image: require('@/assets/brand/demo/demo-cup.webp') },
  { id: 'demo-leaf', image: require('@/assets/brand/demo/demo-leaf.webp') },
  { id: 'demo-lamp', image: require('@/assets/brand/demo/demo-lamp.webp') },
] as const;

export function demoCards(): FeedPhoto[] {
  return scenes.map((scene, index) => ({
    id: scene.id,
    owner_id: DEMO_OWNER,
    storage_path: `demo/${scene.id}.webp`,
    localImage: scene.image,
    caption: null,
    stage: 'new',
    likes_count: 0,
    downs_count: null,
    stage_reached_at: '2026-12-05T00:00:00Z',
    expires_at: null,
    grace_until: null,
    created_at: new Date(Date.UTC(2026, 11, 5, 0, index)).toISOString(),
    username: '',
    avatar_url: null,
    my_vote: null,
    demo: true,
  }));
}

/** Demo cards appear only while the public feed has nobody else's photos. */
export function withDemoDeck(
  photos: FeedPhoto[],
  userId: string,
  enabled = DEMO_DECK_ENABLED,
): FeedPhoto[] {
  const real = photos.filter((photo) => !photo.demo);
  if (!enabled || real.some((photo) => photo.owner_id !== userId)) return real;
  return [...real, ...demoCards()];
}

/** Local-only vote. Never call this for a real photo. */
export function applyDemoVote(photo: FeedPhoto, value: VoteValue | null): FeedPhoto {
  return { ...photo, my_vote: value };
}
