// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCT_CONFIG } from './product-config';
import {
  accountDeletionReady,
  capabilityFromHttp,
  deletionEmailFallback,
  deletionOnSignIn,
  isMissingRpc,
  purgeIsEnabled,
  rpcListed,
} from './account-deletion';
import { signUpUserData } from './auth-actions';

describe('account deletion', () => {
  test('the permanent purge is off unless the flag is turned on', () => {
    expect(PRODUCT_CONFIG.accountPurgeEnabled).toBe(false);
    expect(PRODUCT_CONFIG.accountDeleteGraceDays).toBe(30);
    expect(purgeIsEnabled(false)).toBe(false);
    expect(purgeIsEnabled(true)).toBe(true);
  });

  test('a missing deletion RPC is recognized, and sign-in asks before restoring', () => {
    expect(isMissingRpc({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true);
    expect(isMissingRpc({ message: 'permission denied' })).toBe(false);
    expect(rpcListed({ paths: { '/rpc/request_account_deletion': {} } }, 'request_account_deletion')).toBe(
      true,
    );
    expect(rpcListed({ paths: { '/profiles': {} } }, 'request_account_deletion')).toBe(false);
    expect(deletionOnSignIn(true)).toBe('ask');
    expect(deletionOnSignIn(false)).toBe('enter');
  });

  test('sign-up stores the age confirmation and never a birthdate', () => {
    const data = signUpUserData({ username: 'dolev', displayName: 'Dolev' });
    expect(data).toEqual({
      username: 'dolev',
      age_confirmed_16: true,
      display_name: 'Dolev',
    });
    expect(Object.keys(data).join(' ')).not.toMatch(/birth|dob|date/i);
  });

  test('401, 404, and any non-success mean deletion is not available', async () => {
    const listed = { paths: { '/rpc/request_account_deletion': {} } };
    expect(capabilityFromHttp(401, listed, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(403, listed, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(404, listed, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(500, listed, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(200, null, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(200, 'nope', 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(200, { paths: {} }, 'request_account_deletion')).toBe(false);
    expect(capabilityFromHttp(200, listed, 'request_account_deletion')).toBe(true);

    const previousUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const previousKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    const previousFetch = global.fetch;

    async function probe(status, json) {
      global.fetch = jest.fn(async () => ({ status, json })) as unknown as typeof fetch;
      return accountDeletionReady(true);
    }

    await expect(probe(200, async () => listed)).resolves.toBe(true);
    await expect(probe(401, async () => listed)).resolves.toBe(false);
    await expect(probe(404, async () => listed)).resolves.toBe(false);
    await expect(probe(500, async () => listed)).resolves.toBe(false);
    await expect(
      probe(200, async () => {
        throw new Error('not json');
      }),
    ).resolves.toBe(false);
    global.fetch = jest.fn(async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    await expect(accountDeletionReady(true)).resolves.toBe(false);
    global.fetch = jest.fn((_input, init) => {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }) as unknown as typeof fetch;
    jest.useFakeTimers();
    const timedOut = accountDeletionReady(true);
    jest.advanceTimersByTime(5000);
    await expect(timedOut).resolves.toBe(false);
    jest.useRealTimers();
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = previousKey;
  });

  test('an empty contact email is not rendered as a blank address', () => {
    expect(PRODUCT_CONFIG.contactEmail).toBe('');
    expect(deletionEmailFallback('')).toBe(
      'דרך האינטרנט, גם בלי האפליקציה, פנו אלינו דרך האפליקציה.',
    );
    expect(deletionEmailFallback('  ')).not.toContain('@');
    expect(deletionEmailFallback('hello@wipe.test')).toContain('hello@wipe.test');
    expect(deletionEmailFallback('hello@wipe.test')).not.toMatch(/\{\{email\}\}/);
  });

  test('the public delete page stays up when signed out, and the 30-day promise stays behind the flag', () => {
    expect(PRODUCT_CONFIG.accountDeletionEnabled).toBe(false);
    const root = join(__dirname, '../..');
    const screen = readFileSync(join(root, 'src/app/delete-account.tsx'), 'utf8');
    const settings = readFileSync(join(root, 'src/app/(app)/(tabs)/settings/index.tsx'), 'utf8');
    const privacy = readFileSync(join(root, 'src/app/privacy.tsx'), 'utf8');
    expect(screen).not.toContain('return <Redirect');
    expect(screen).toContain('testID="delete-account-public"');
    expect(screen).toContain('testID="delete-account-email"');
    expect(screen).toContain('deletionEmailFallback()');
    expect(screen).toContain('PRODUCT_CONFIG.accountDeletionEnabled && !isAuthed');
    const pushAt = settings.indexOf("router.push('/delete-account'");
    const enabledAt = settings.lastIndexOf('accountDeletionEnabled', pushAt);
    expect(pushAt).toBeGreaterThan(-1);
    expect(settings.slice(enabledAt, pushAt)).toContain('?');
    expect(settings).toContain('testID="delete-account-email-fallback"');
    expect(settings.slice(settings.indexOf('delete-account-email-fallback') - 200)).not.toContain(
      "router.push('/settings'",
    );
    const noteAt = settings.indexOf('testID="settings-delete-note"');
    const flagAt = settings.lastIndexOf('PRODUCT_CONFIG.accountDeletionEnabled', noteAt);
    expect(flagAt).toBeGreaterThan(-1);
    expect(settings.slice(flagAt, noteAt)).toContain('?');
    expect(privacy).toContain('testID="privacy-delete-account"');
    expect(privacy).toContain("router.push('/delete-account'");
    const blockedAt = settings.indexOf('testID="open-blocked"');
    expect(blockedAt).toBeGreaterThan(-1);
    expect(settings.slice(blockedAt - 500, blockedAt)).not.toContain('placeholderSettingsEnabled');
    expect(settings.indexOf("t('settings.my_reports')")).toBeGreaterThan(
      settings.indexOf('PRODUCT_CONFIG.placeholderSettingsEnabled'),
    );
  });
});
