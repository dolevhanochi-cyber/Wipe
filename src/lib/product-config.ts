/**
 * v7.1 product settings. The server copy is public.product_config in
 * supabase/migrations/20261205101200_product_config.sql, which is not applied.
 * stage_config keeps the older stage clock. This file does not change it.
 */

export const USERNAME_PATTERN_SOURCE = '^(?![.])(?!.*[.]$)(?!.*[.]{2})[a-z0-9._]{3,20}$';

export const PRODUCT_CONFIG = {
  captionMaxLength: 80,
  dangerMinFactor: 0.2,
  dangerMinFloor: 5,
  dangerMinCap: 20,
  dangerMinLocksAtUpload: true,
  uploadsPerDay: 3,
  maxLivePhotos: 3,
  dayReset: 'midnight_Asia/Jerusalem',
  hiddenCountsAsLive: true,
  usernameMinLength: 3,
  usernameMaxLength: 20,
  usernamePattern: new RegExp(USERNAME_PATTERN_SOURCE),
  usernameReserved: ['admin', 'wipe', 'support'],
  usernameCaseInsensitiveUnique: true,
  usernameImmutable: true,
  displayNameMaxLength: 30,
  displayNameChangeIntervalDays: 7,
  wowShareRounding: 'floor',
  wowMaxShare: 0.5,
  wowShareCapAppliesToBinR: true,
  wowDangerUsesShareCap: false,
  wowCountsTowardActiveVoters: false,
  wowValueInBin: 1,
  wowNotifyGroupMinutes: 60,
  wowPushMaxPerDay: 3,
  wowValue: 5,
  wowDailyLimit: 3,
  wowTimezone: 'Asia/Jerusalem',
  wowUnlockOn: 'first_silver',
  wowLongpressMs: 450,
  wowLongpressSlopPx: 10,
  // Off until 20261211120000_wow.sql is applied. No long-press, chip, or request may touch wows before then.
  wowEnabled: true as boolean,
  // Spec 11.18 sets reactions_enabled = true on the server. The client stays off until
  // 20261211130000_reactions.sql is applied, so the feed never asks for a missing column.
  reactionsEnabled: true as boolean,
  reactionFaces: [1, 2, 3, 4, 5, 6, 8] as readonly number[],
  reactionOwnPhoto: false,
  reactionAllowedInBin: false,
  reactionRateLimitPerMin: 30,
  binHours: 48,
  binWarningHours: 6,
  binReturnTimerHours: 24,
  binMaxTrips: 1,
  binReturnFactor: 0.5,
  binReturnMin: 3,
  binReturnMax: 15,
  binOn24hMiss: false,
  // Off until 20261211140000_recycle_bin.sql is applied. The stage job that fills the bin
  // (12-hour check, return at R, delete at 48h) is not built, so the tab shows an empty bin until it is.
  // מגן L-22: turn this on only together with the stage job. The database copy of this flag is
  // product_config.recycle_bin_client_live (20261213120000_bin_job_together.sql); a CHECK keeps it equal
  // to stage_job_enabled. Ship the build with this true, then set both server flags in ONE statement.
  recycleBinEnabled: false as boolean,
  // Off until 20261212120000_adjustable_thresholds.sql is applied. Then the client reads the
  // thresholds locked on each photo (photo_private.thresholds) and upload_thresholds().
  adjustableThresholdsEnabled: false as boolean,
  // Off until 20261212150000_weekly_stars.sql is applied. Then the stars screen reads the
  // server-ranked weekly boards (likes only) and the profile shows the ×N crown.
  weeklyStarsEnabled: false as boolean,
  // Reset day of the weekly boards when the server copy cannot be read (0 = Sunday, 2 = Tuesday).
  weeklyResetDow: 2,
  weeklyTopN: 30,
  minAge: 16,
  storeBirthDate: false,
  passwordMinLength: 10,
  emailVerificationRequired: true,
  emailUnverifiedCannotVoteOrUpload: true,
  accountDeleteGraceDays: 30,
  accountPurgeEnabled: false,
  backupRetentionDays: 30,
  backupRedeletePurgedAccountsOnRestore: true,
  hiddenNotifyOwner: true,
  reportAutohideThreshold: 3,
  reportAutohideDistinctReporters: true,
  uploadAutoModeration: false,
  // A person can file 10 reports a day. Enough to flag a bad evening, not a script.
  reportDailyQuota: 10,
  // Five reports in a rolling hour. A burst cannot spend the whole day in one minute.
  reportHourlyQuota: 5,
  blockDailyLimit: 20,
  blockBurstLimit: 10,
  blockBurstWindowMinutes: 10,
  blockUndoSeconds: 5,
  // Empty until Dolev sets a real address. The delete page must not print a blank.
  contactEmail: '',
  // Reports from accounts younger than a day do not count toward the 3-report hide.
  reportMinAccountAgeHours: 24,
  // Off until the v7.1 migrations are applied and a real deletion page URL exists.
  privacyPageEnabled: false,
  // Off until the account-deletion migration is applied and QA'd. The row stays hidden and /delete-account redirects home.
  accountDeletionEnabled: false as boolean,
  // Off until the blocks migration is applied. No menu, row, or request may touch public.blocks before then.
  blockingEnabled: false as boolean,
  // Off until strip-photo-exif is deployed. A failed server strip must not fail an upload while this is false.
  exifServerStripRequired: true as boolean,
  // v7.7 item 62: the avatar is one of the 8 roll faces (decision 24). Off until
  // 20261217130000_avatar_face.sql is applied; then no gallery upload and no letter avatar.
  avatarFacesEnabled: false as boolean,
  // v7.7 item 63: the edit-profile screen (display name every 7 days, username locked, no bio).
  // Off until 20261205110000_open_beta_account.sql (display_name, display_name_changed_at) is applied.
  profileEditEnabled: false as boolean,
  // v7.8a item 1 (gap X2): the owner deletes their own photo (soft delete; no upload or live slot comes back).
  // Off until 20261218120000_own_photo_delete.sql (public.delete_own_photo) is applied.
  ownPhotoDeleteEnabled: false as boolean,
  // v7.8a item 3 (decision 68, spec 11.35): the bio on both profiles and its edit screen.
  // Off until 20261218130000_profile_bio.sql (profiles.bio, public.set_bio) is applied. Independent of
  // profileEditEnabled (63): with this on, "עריכת פרופיל" opens the edit screen even while 63 is off.
  bioEnabled: false as boolean,
  // v7.7 A4: terms consent box at sign-up (spec 11.23). Off until the legal drafts are approved and
  // published; the box also needs both links below. 20261217140000_terms_consent.sql records the version.
  termsConsentEnabled: false as boolean,
  // Published terms and community rules pages. Empty: no link, and the consent box stays hidden.
  termsUrl: '',
  rulesUrl: '',
  // v7.7.1 F10: hide other people's expired photos from the feed. Off: production has no stage job,
  // so photos stay past their deadline and hiding them would empty the feed. Off = the feed as in v7.6c.
  feedHideExpiredEnabled: false as boolean,
  // F01/F02: the "check your email" screen and resend. Off: how confirmation runs is open with Dolev (decision 64).
  emailCheckScreenEnabled: false as boolean,
  // Blocked users, reports, rules, terms, and help have no screens yet.
  placeholderSettingsEnabled: false,
  // The Following feed is not built. The chip stays hidden until it is.
  followingTabEnabled: false,
  // No push delivery is built. The privacy page hides the push lines while this is false.
  pushNotificationsEnabled: false,
} as const;

/** M = 20% of S, 0.5 rounds up, then clamp 5..20 (decisions 23, 37, 50). Locked onto a photo at upload. */
export function dangerMinDowns(silverLikeGoal: number): number {
  const raw = Math.floor(silverLikeGoal * PRODUCT_CONFIG.dangerMinFactor + 0.5);
  return Math.min(PRODUCT_CONFIG.dangerMinCap, Math.max(PRODUCT_CONFIG.dangerMinFloor, raw));
}

/** The pattern applies to the lowercase form. Uniqueness ignores case. */
export function usernameMatchesPattern(value: string): boolean {
  return PRODUCT_CONFIG.usernamePattern.test(value.trim().toLowerCase());
}

export function usernameIsReserved(value: string): boolean {
  const name = value.trim().toLowerCase();
  return (PRODUCT_CONFIG.usernameReserved as readonly string[]).includes(name);
}

/** Floor is the approved rounding. The cap is a share of one threshold. */
export function wowShareLimit(threshold: number): number {
  const raw = threshold * PRODUCT_CONFIG.wowMaxShare;
  if (PRODUCT_CONFIG.wowShareRounding === 'floor') return Math.floor(raw);
  return raw;
}
