// @ts-nocheck
/* eslint-disable import/first */
const mockCalls: { op: string; args: unknown[] }[] = [];
let mockReply: { data: unknown; error: unknown } = { data: null, error: null };

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => {
      const chain = {
        select: (...args) => {
          mockCalls.push({ op: `select:${table}`, args });
          return chain;
        },
        update: (...args) => {
          mockCalls.push({ op: `update:${table}`, args });
          return chain;
        },
        eq: (...args) => {
          mockCalls.push({ op: 'eq', args });
          return Object.assign(Promise.resolve(mockReply), { maybeSingle: () => Promise.resolve(mockReply) });
        },
      };
      return chain;
    },
  }),
}));

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { t } from '@/i18n';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import {
  cleanDisplayName,
  displayNameDaysLeft,
  displayNameErrorMessage,
  loadOwnNames,
  saveDisplayName,
  shownName,
} from '@/lib/edit-profile';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const config = PRODUCT_CONFIG as { profileEditEnabled: boolean };
const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-20T12:00:00Z');

async function withEdit<T>(run: () => Promise<T>): Promise<T> {
  config.profileEditEnabled = true;
  try {
    return await run();
  } finally {
    config.profileEditEnabled = false;
  }
}

beforeEach(() => {
  mockCalls.length = 0;
  mockReply = { data: null, error: null };
});

describe('item 63: edit profile (decisions 42, 50, 51)', () => {
  test('the flag ships off and nothing is read', async () => {
    expect(PRODUCT_CONFIG.profileEditEnabled).toBe(false);
    await expect(loadOwnNames('me')).rejects.toThrow('profile_edit_disabled');
    expect((await saveDisplayName('me', 'x', { displayName: null, changedAt: null })).ok).toBe(false);
    expect(mockCalls).toEqual([]);
  });

  test('7-day rule: displayNameChangeAllowed is what decides, days are rounded up', () => {
    expect(PRODUCT_CONFIG.displayNameChangeIntervalDays).toBe(7);
    expect(displayNameDaysLeft(null, now)).toBe(0);
    expect(displayNameDaysLeft(new Date(now - 7 * DAY).toISOString(), now)).toBe(0);
    expect(displayNameDaysLeft(new Date(now - 6.5 * DAY).toISOString(), now)).toBe(1);
    expect(displayNameDaysLeft(new Date(now - 1000).toISOString(), now)).toBe(7);
    expect(read('src/lib/edit-profile.ts')).toContain('displayNameChangeAllowed(current.changedAt, nowMs)');
  });

  test('empty means no display name, and the username is shown', () => {
    expect(cleanDisplayName('   ')).toBeNull();
    expect(cleanDisplayName(' נועה ')).toBe('נועה');
    expect(shownName(null, 'noa')).toBe('noa');
    expect(shownName('  ', 'noa')).toBe('noa');
    expect(shownName('Noa S', 'noa')).toBe('Noa S');
  });

  test('saving sends display_name only, never the username', async () => {
    const result = await withEdit(() => saveDisplayName('me', ' Noa ', { displayName: null, changedAt: null }, now));
    expect(result).toEqual({ ok: true, displayName: 'Noa' });
    expect(mockCalls).toEqual([
      { op: 'update:profiles', args: [{ display_name: 'Noa' }] },
      { op: 'eq', args: ['id', 'me'] },
    ]);
  });

  test('too soon, too long, or unchanged: no request', async () => {
    const recent = { displayName: 'Noa', changedAt: new Date(now - 2 * DAY).toISOString() };
    const soon = await withEdit(() => saveDisplayName('me', 'Other', recent, now));
    expect(soon).toEqual({ ok: false, message: t('profile.display_name_change_wait', { n: 5 }) });
    const long = await withEdit(() => saveDisplayName('me', 'x'.repeat(31), { displayName: null, changedAt: null }, now));
    expect(long).toEqual({ ok: false, message: t('err.display_name_long') });
    const same = await withEdit(() => saveDisplayName('me', ' Noa', recent, now));
    expect(same).toEqual({ ok: true, displayName: 'Noa' });
    expect(mockCalls).toEqual([]);
  });

  test('server refusals map to the right words', () => {
    expect(displayNameErrorMessage({ message: 'display_name_too_soon' })).toBe(t('err.display_name_too_soon'));
    expect(displayNameErrorMessage({ message: 'display_name_long' })).toBe(t('err.display_name_long'));
    expect(displayNameErrorMessage({ message: 'username_immutable' })).toBe(t('err.generic'));
  });

  test('the screen: username locked, display name, face; the bio only behind its own flag (decision 68)', () => {
    const screen = read('src/app/(app)/(tabs)/settings/profile.tsx');
    expect(screen).toContain("t('profile.username_locked')");
    expect(screen).toContain("t('profile.display_name_change_wait'");
    expect(screen).toContain("'/avatar?change=1'");
    // v7.8a: the old sample keys are never a user's bio; the field comes from BioField behind bioEnabled.
    expect(screen).not.toMatch(/'profile\.bio'|'other\.bio'/);
    expect(screen).toContain('{editBio ? <BioField');
    expect(screen).toContain('if (!editNames && !editBio) return <Redirect');
    expect(read('src/app/(app)/(tabs)/profile.tsx')).toContain("profileEditEnabled() || bioEnabled() ? '/settings/profile' : '/settings'");
    expect(read('src/app/(app)/(tabs)/settings/index.tsx')).toContain("router.push('/settings/profile' as Href)");
    for (const catalog of [he, en]) {
      expect(typeof catalog.profile.username_locked).toBe('string');
      expect(catalog.profile.display_name_change_wait).toContain('{{n}}');
      expect(typeof catalog.profile.saved).toBe('string');
    }
  });
});

describe('item 63 server rules on PGlite', () => {
  test('first name free, 7 days, 30 chars, username locked, owner only', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/edit-profile.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('EDIT PROFILE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
