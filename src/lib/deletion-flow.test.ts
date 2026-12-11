// @ts-nocheck
import fs from 'node:fs';
import path from 'node:path';

import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { accountDeletionRequestedAt, deletionDaysLeft } from '@/lib/account-deletion';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const DAY = 86400000;
const now = Date.parse('2026-12-20T10:00:00Z');

describe('41: account deletion client flow, 30-day grace (spec 11.25), flag stays off', () => {
  test('flags: deletion and the final purge stay off', async () => {
    expect(PRODUCT_CONFIG.accountDeletionEnabled).toBe(false);
    expect(PRODUCT_CONFIG.accountPurgeEnabled).toBe(false);
    expect(PRODUCT_CONFIG.accountDeleteGraceDays).toBe(30);
    expect(await accountDeletionRequestedAt('me')).toBeNull();
  });

  test('days left count down from 30, rounded up, never below 0 or above 30', () => {
    expect(deletionDaysLeft(new Date(now).toISOString(), now)).toBe(30);
    expect(deletionDaysLeft(new Date(now - 1000).toISOString(), now)).toBe(30);
    expect(deletionDaysLeft(new Date(now - 10 * DAY).toISOString(), now)).toBe(20);
    expect(deletionDaysLeft(new Date(now - 29.5 * DAY).toISOString(), now)).toBe(1);
    expect(deletionDaysLeft(new Date(now - 40 * DAY).toISOString(), now)).toBe(0);
    expect(deletionDaysLeft(new Date(now + 5 * DAY).toISOString(), now)).toBe(30);
    expect(deletionDaysLeft(null, now)).toBe(30);
    expect(deletionDaysLeft('not a date', now)).toBe(30);
  });

  test('sign-in choice shows the real days left, restore or continue', () => {
    const choice = read('src/components/account/DeletionChoice.tsx');
    expect(choice).toContain("t('delete.scheduled_sub', { n: deletionDaysLeft(pendingDeletionAt, nowMs) })");
    expect(choice).toContain("t('delete.restore_account')");
    expect(choice).toContain("t('delete.continue')");
    expect(read('src/auth/AuthProvider.tsx')).toContain('accountDeletionRequestedAt(userId)');
  });

  test('the request screen explains the grace before the confirm (screen 08c)', () => {
    const screen = read('src/app/delete-account.tsx');
    const grace = screen.indexOf("t('delete.grace_title')");
    expect(grace).toBeGreaterThan(0);
    expect(screen.indexOf("t('delete.grace_sub')")).toBeGreaterThan(grace);
    expect(screen.indexOf("label={t('delete.grace_confirm')}")).toBeGreaterThan(grace);
    expect(screen).toContain('if (!PRODUCT_CONFIG.accountDeletionEnabled) return <Redirect');
    // the client never calls the purge
    for (const file of ['src/app/delete-account.tsx', 'src/components/account/DeletionChoice.tsx', 'src/lib/account-deletion.ts']) {
      expect(read(file)).not.toMatch(/purge_expired_accounts|account_file_purge/);
    }
  });

  test('strings in both catalogs', () => {
    for (const catalog of [he, en]) {
      for (const key of ['grace_title', 'grace_sub', 'grace_confirm', 'scheduled_title', 'scheduled_sub', 'restore_account', 'continue']) {
        expect(typeof catalog.delete[key]).toBe('string');
      }
      expect(catalog.delete.scheduled_sub).toContain('{{n}}');
    }
  });
});
