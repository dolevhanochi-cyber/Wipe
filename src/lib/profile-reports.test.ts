// @ts-nocheck
/* eslint-disable import/first */
// v7.7 bug 5: report a person with no visible photo; block + report sends both.
const mockInsert = jest.fn();
const mockSelectPhotos = jest.fn();
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table) =>
      table === 'reports'
        ? { insert: (row) => mockInsert(row) }
        : {
            select: () => ({
              eq: () => ({ order: () => ({ limit: () => mockSelectPhotos() }) }),
            }),
          },
  }),
}));

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fileProfileReport, profileReportsMissing } from '@/lib/admin';
import { reportErrorMessage } from '@/lib/report-errors';
import { t } from '@/i18n';

const root = join(__dirname, '..', '..');

beforeEach(() => {
  mockInsert.mockReset();
  mockSelectPhotos.mockReset();
});

describe('bug 5: profile reports', () => {
  test('a person is reported directly, with no photo needed', async () => {
    mockInsert.mockResolvedValue({ error: null });
    await fileProfileReport({ reporterId: 'me', ownerId: 'them', reason: 'spam' });
    expect(mockInsert).toHaveBeenCalledWith({ reporter_id: 'me', reported_user_id: 'them', reason: 'spam' });
    expect(mockSelectPhotos).not.toHaveBeenCalled();
  });

  test('before the migration: falls back to the photo read before the block', async () => {
    mockInsert
      .mockResolvedValueOnce({ error: { code: 'PGRST204', message: "Could not find the 'reported_user_id' column of 'reports'" } })
      .mockResolvedValueOnce({ error: null });
    await fileProfileReport({ reporterId: 'me', ownerId: 'them', reason: 'spam', fallbackPhotoId: 'p1' });
    expect(mockInsert).toHaveBeenLastCalledWith({ reporter_id: 'me', photo_id: 'p1', reason: 'spam' });
  });

  test('before the migration with no photo at all: a clear failure, not a crash', async () => {
    mockInsert.mockResolvedValue({ error: { code: '42703', message: 'column "reported_user_id" does not exist' } });
    mockSelectPhotos.mockResolvedValue({ data: [], error: null });
    await expect(fileProfileReport({ reporterId: 'me', ownerId: 'them', reason: 'x' })).rejects.toThrow('no_photo');
  });

  test('other errors are not swallowed; duplicates read as "already reported"', async () => {
    const dup = { code: '23505', message: 'duplicate key value violates unique constraint "reports_one_per_person"' };
    mockInsert.mockResolvedValue({ error: dup });
    await expect(fileProfileReport({ reporterId: 'me', ownerId: 'them', reason: 'x' })).rejects.toBe(dup);
    expect(profileReportsMissing(dup)).toBe(false);
    expect(reportErrorMessage(dup)).toBe(t('report.duplicate_user'));
  });

  test('the profile screen and the feed send the report with the block', () => {
    const profile = readFileSync(join(root, 'src/app/(app)/(tabs)/u/[username].tsx'), 'utf8');
    const confirm = profile.slice(profile.indexOf('onConfirm={(alsoReport, reason)'));
    expect(confirm.indexOf('await blockUser')).toBeLessThan(confirm.indexOf('await fileProfileReport'));
    expect(profile).not.toMatch(/if \(!reportPhotoId\)/);
    const feed = readFileSync(join(root, 'src/app/(app)/(tabs)/index.tsx'), 'utf8');
    const onBlocked = feed.slice(feed.indexOf('onBlocked={(blockedPhoto, alsoReport, reason)'));
    expect(onBlocked.indexOf('fileReport({ reporterId: userId, photoId: blockedPhoto.id, reason })')).toBeGreaterThan(0);
    const admin = readFileSync(join(root, 'src/app/(app)/admin.tsx'), 'utf8');
    expect(admin).toContain('report-profile-');
  });

  test('PGlite: migration 20261217150000 and its rollback', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/profile-reports.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('PROFILE REPORTS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 150000);
});
