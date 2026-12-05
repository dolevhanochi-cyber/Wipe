import { PRODUCT_CONFIG } from './product-config';
import { purgeIsEnabled } from './account-deletion';

describe('account deletion', () => {
  test('the permanent purge is off unless the flag is turned on', () => {
    expect(PRODUCT_CONFIG.accountPurgeEnabled).toBe(false);
    expect(PRODUCT_CONFIG.accountDeleteGraceDays).toBe(30);
    expect(purgeIsEnabled(false)).toBe(false);
    expect(purgeIsEnabled(true)).toBe(true);
  });
});
