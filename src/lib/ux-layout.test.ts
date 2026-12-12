// @ts-nocheck
import { readFileSync } from 'fs';
import { join } from 'path';

import { TABBAR } from '@/constants/tabbar';
import { t } from '@/i18n';

const src = (file) => readFileSync(join(__dirname, '..', file), 'utf8');

describe('F19: weekly stars screen', () => {
  const stars = src('app/(app)/(tabs)/stars.tsx');
  test('"my place" card is inside the scroll content, not pinned behind the tab bar', () => {
    const scrollEnd = stars.indexOf('</ScrollView>');
    expect(stars.indexOf('testID="stars-my-rank"')).toBeGreaterThan(0);
    expect(stars.indexOf('testID="stars-my-rank"')).toBeLessThan(scrollEnd);
  });
  test('"הכול" is a 44 target and the two empty areas say different things', () => {
    expect(stars.match(/style=\{styles\.linkHit\}/g)).toHaveLength(2);
    expect(stars).toMatch(/linkHit: \{\s*minHeight: 44,\s*minWidth: 44/);
    expect(t('stars.empty_creators')).toBe('עוד אין יוצרים השבוע');
    expect(t('stars.empty_photos')).toBe('עוד אין תמונות השבוע');
    expect(t('stars.empty_creators')).not.toBe(t('stars.empty_photos'));
  });
});

describe('F20: other profile has a way out', () => {
  const other = src('app/(app)/(tabs)/u/[username].tsx');
  test('back link always, back to feed when unavailable, same wording as blocked (spec 11.31)', () => {
    // v7.8a item 2: the header back works in every state: history first, a direct link to the feed.
    expect(other).toContain('testID="other-back"');
    expect(other).toContain("if (router.canGoBack()) router.back();\n  else router.replace('/' as Href);");
    expect(other).toContain('profile-unavailable-feed');
    expect(other).toContain("t('upload.back_feed')");
    expect(other).toContain("t('blocked.profile_unavailable_title')");
  });
});

describe('F21 / F32: touch targets and bottom padding', () => {
  test('profile buttons and tabs are 44', () => {
    expect(src('app/(app)/(tabs)/profile.tsx')).not.toMatch(/minHeight: 40\b/);
  });
  test('settings screens under the tab bar keep the list padding', () => {
    expect(TABBAR.listPaddingBottom).toBeGreaterThanOrEqual(96);
    expect(src('app/(app)/(tabs)/settings/profile.tsx')).toContain('paddingBottom: TABBAR.listPaddingBottom');
    expect(src('app/(app)/(tabs)/settings/blocked.tsx')).toContain('paddingBottom: TABBAR.listPaddingBottom');
  });
});
