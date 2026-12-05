import { PRODUCT_CONFIG } from './product-config';
import { ownerNotice, pauseClock, resumeClock, shouldAutoHide } from './moderation';

describe('reports', () => {
  test('three different people hide a photo, and one person reporting three times does not', () => {
    expect(PRODUCT_CONFIG.reportAutohideThreshold).toBe(3);
    expect(PRODUCT_CONFIG.uploadAutoModeration).toBe(false);
    expect(shouldAutoHide(['a', 'b'])).toBe(false);
    expect(shouldAutoHide(['a', 'a', 'a'])).toBe(false);
    expect(shouldAutoHide(['a', 'b', 'c'])).toBe(true);
    expect(shouldAutoHide(['a', 'b', 'b', 'c'])).toBe(true);
  });

  test('hiding pauses the clock and restoring continues it', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    const paused = pauseClock(
      { expiresAt: '2026-12-05T18:00:00Z', graceUntil: '2026-12-05T13:00:00Z' },
      now,
    );
    expect(paused.timerRemainingMs).toBe(6 * 60 * 60 * 1000);
    expect(paused.graceRemainingMs).toBe(60 * 60 * 1000);
    const later = now + 5 * 60 * 60 * 1000;
    expect(resumeClock(paused, later)).toEqual({
      expiresAt: new Date(later + paused.timerRemainingMs!).toISOString(),
      graceUntil: new Date(later + paused.graceRemainingMs!).toISOString(),
    });
  });

  test('the owner notice does not name a reporter', () => {
    const notice = ownerNotice('photo_hidden', 'photo-1');
    expect(notice).toEqual({ kind: 'photo_hidden', photoId: 'photo-1' });
    expect(Object.keys(notice).sort()).toEqual(['kind', 'photoId']);
  });
});
