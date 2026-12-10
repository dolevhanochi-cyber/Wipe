import { STAGE_CONFIG } from './stage-config';
import {
  PRODUCT_CONFIG,
  USERNAME_PATTERN_SOURCE,
  dangerMinDowns,
  usernameIsReserved,
  usernameMatchesPattern,
  wowShareLimit,
} from './product-config';

describe('product config', () => {
  test('locks the danger minimum from the silver goal', () => {
    expect(dangerMinDowns(STAGE_CONFIG.silverLikeGoal)).toBe(20);
    expect(dangerMinDowns(40)).toBe(8);
    expect(dangerMinDowns(99)).toBe(20); // round(19.8), as the server's M (decision 37)
    expect(dangerMinDowns(10)).toBe(PRODUCT_CONFIG.dangerMinFloor);
    expect(dangerMinDowns(1000)).toBe(PRODUCT_CONFIG.dangerMinCap);
    expect(PRODUCT_CONFIG.dangerMinLocksAtUpload).toBe(true);
  });

  test('keeps the username pattern and the reserved names in config', () => {
    expect(USERNAME_PATTERN_SOURCE).toBe('^(?![.])(?!.*[.]$)(?!.*[.]{2})[a-z0-9._]{3,20}$');
    expect(usernameMatchesPattern('ab.c')).toBe(true);
    expect(usernameMatchesPattern('Ab.c')).toBe(true);
    expect(usernameMatchesPattern('ab')).toBe(false);
    expect(usernameMatchesPattern('.abc')).toBe(false);
    expect(usernameMatchesPattern('abc.')).toBe(false);
    expect(usernameMatchesPattern('ab..c')).toBe(false);
    expect(usernameMatchesPattern('ab c')).toBe(false);
    expect(usernameIsReserved('Wipe')).toBe(true);
    expect(usernameIsReserved('ada')).toBe(false);
    expect(PRODUCT_CONFIG.displayNameMaxLength).toBe(30);
    expect(PRODUCT_CONFIG.displayNameChangeIntervalDays).toBe(7);
  });

  test('stores the wow, caption, and upload limits from v7.1', () => {
    expect(PRODUCT_CONFIG.captionMaxLength).toBe(80);
    expect(PRODUCT_CONFIG.uploadsPerDay).toBe(3);
    expect(PRODUCT_CONFIG.maxLivePhotos).toBe(3);
    expect(PRODUCT_CONFIG.dayReset).toBe('midnight_Asia/Jerusalem');
    expect(PRODUCT_CONFIG.hiddenCountsAsLive).toBe(true);
    expect(PRODUCT_CONFIG.wowShareRounding).toBe('floor');
    expect(wowShareLimit(11)).toBe(5);
    expect(PRODUCT_CONFIG.wowShareCapAppliesToBinR).toBe(true);
    expect(PRODUCT_CONFIG.wowDangerUsesShareCap).toBe(false);
    expect(PRODUCT_CONFIG.wowCountsTowardActiveVoters).toBe(false);
    expect(PRODUCT_CONFIG.backupRedeletePurgedAccountsOnRestore).toBe(true);
    expect(PRODUCT_CONFIG.storeBirthDate).toBe(false);
    expect(PRODUCT_CONFIG.accountPurgeEnabled).toBe(false);
    expect(PRODUCT_CONFIG.reportDailyQuota).toBe(10);
    expect(PRODUCT_CONFIG.reportHourlyQuota).toBe(5);
    expect(PRODUCT_CONFIG.passwordMinLength).toBe(10);
    expect(PRODUCT_CONFIG.reportMinAccountAgeHours).toBe(24);
    expect(PRODUCT_CONFIG.privacyPageEnabled).toBe(false);
    expect(PRODUCT_CONFIG.contactEmail).toBe('');
    expect(PRODUCT_CONFIG.accountDeletionEnabled).toBe(false);
    expect(PRODUCT_CONFIG.blockingEnabled).toBe(false);
    expect(PRODUCT_CONFIG.exifServerStripRequired).toBe(true);
    expect(PRODUCT_CONFIG.placeholderSettingsEnabled).toBe(false);
    expect(PRODUCT_CONFIG.followingTabEnabled).toBe(false);
    expect(PRODUCT_CONFIG.pushNotificationsEnabled).toBe(false);
  });
});
