import { notifyPhotosChanged, subscribePhotoRefresh } from './photo-refresh';

describe('photo refresh', () => {
  test('a successful upload notifies current subscribers and skips ones that left', () => {
    const seen: string[] = [];
    const stopFeed = subscribePhotoRefresh(() => seen.push('feed'));
    const stopProfile = subscribePhotoRefresh(() => seen.push('profile'));
    notifyPhotosChanged();
    stopFeed();
    notifyPhotosChanged();
    stopProfile();
    expect(seen).toEqual(['feed', 'profile', 'profile']);
  });
});
