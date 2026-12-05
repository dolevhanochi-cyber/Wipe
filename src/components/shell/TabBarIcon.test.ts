import { size } from '@/constants/theme';

import { TAB_NOTIFICATION_ICON } from './TabBarIcon';

describe('tab bar icons', () => {
  test('notifications use the glossy roll, and the count badge sits clear of the bubble', () => {
    expect(TAB_NOTIFICATION_ICON).toBe('talking-roll');
    expect(size.tabNotifBadgeLeft).toBe(-5);
    expect(size.tabNotifBadgeTop).toBe(-3);
  });
});
