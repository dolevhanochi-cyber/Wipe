import { TAB_NOTIFICATION_ICON } from './TabBarIcon';

describe('tab bar icons', () => {
  test('notifications stay on the bell until that mapping is changed', () => {
    expect(TAB_NOTIFICATION_ICON).toBe('ringing-roll');
  });
});
