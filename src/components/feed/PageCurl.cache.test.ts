// מגן L-20: the curl image cache keeps only the most recently used images.
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ uri: 'mem://overlay.webp' }) } }));
jest.mock('expo-image', () => ({ Image: Object.assign(() => null, { prefetch: jest.fn(async () => true) }) }));

// eslint-disable-next-line import/first
import { CURL_IMAGE_CACHE_LIMIT, rememberImage } from '@/components/feed/PageCurl';

describe('curl image cache (L-20)', () => {
  test('the limit is about 20 images', () => {
    expect(CURL_IMAGE_CACHE_LIMIT).toBe(20);
  });

  test('never grows past the limit and drops the oldest first', () => {
    const cache = new Map<string, { uri: string }>();
    let made = 0;
    for (let i = 0; i < 60; i += 1) {
      rememberImage(cache, `u${i}`, () => {
        made += 1;
        return { uri: `u${i}` };
      });
      expect(cache.size).toBeLessThanOrEqual(CURL_IMAGE_CACHE_LIMIT);
    }
    expect(made).toBe(60);
    expect(cache.has('u39')).toBe(false);
    expect(cache.has('u40')).toBe(true);
    expect(cache.has('u59')).toBe(true);
  });

  test('a hit is reused and becomes the newest', () => {
    const cache = new Map<string, number>();
    const make = jest.fn(() => 1);
    rememberImage(cache, 'a', make, 3);
    rememberImage(cache, 'b', make, 3);
    rememberImage(cache, 'c', make, 3);
    rememberImage(cache, 'a', make, 3); // hit: a is now newest
    rememberImage(cache, 'd', make, 3); // drops b, the oldest
    expect(make).toHaveBeenCalledTimes(4);
    expect([...cache.keys()]).toEqual(['c', 'a', 'd']);
  });
});
