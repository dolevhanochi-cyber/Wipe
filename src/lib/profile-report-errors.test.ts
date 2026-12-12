// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { t } from '@/i18n';
import { profileReportErrorMessage } from '@/lib/profile-report-errors';

jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockSupabase }));
const mockSupabase = {
  from: (table: string) => {
    if (table === 'reports') {
      return { insert: async () => ({ error: { code: 'PGRST204', message: "Could not find the 'reported_user_id' column of 'reports'" } }) };
    }
    const chain = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      order: () => chain,
      limit: async () => ({ data: [], error: null }),
    };
    return chain;
  },
};

// eslint-disable-next-line import/first
import { fileProfileReport } from '@/lib/admin';

describe('B28-3: reporting a person with no photo before 20261217150000', () => {
  test('the old schema and no photo end in no_photo, shown as "service not ready", not the generic error', async () => {
    const failure = await fileProfileReport({ reporterId: 'me', ownerId: 'noa', reason: 'spam' }).catch((caught) => caught);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe('no_photo');
    expect(profileReportErrorMessage(failure)).toBe(t('err.schema'));
    expect(profileReportErrorMessage(failure)).not.toBe(t('err.generic'));
  });

  test('other errors keep the existing mapping', () => {
    expect(profileReportErrorMessage({ code: '42501', message: 'report_hourly_limit' })).toBe(t('report.rate_limited'));
    expect(profileReportErrorMessage(new Error('fetch failed'))).toBe(t('err.generic'));
  });

  test('B28-2 and B28-3 coexist: a duplicate user report keeps the user wording', () => {
    expect(profileReportErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "reports_one_per_person"' })).toBe(t('report.duplicate_user'));
    expect(profileReportErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "reports_pkey"' })).toBe(t('report.duplicate_user'));
  });

  test('the profile report sheet and the block + report handler on /u both use it', () => {
    const screen = readFileSync(join(__dirname, '../app/(app)/(tabs)/u/[username].tsx'), 'utf8');
    expect(screen.split('.catch((caught) => setReportError(profileReportErrorMessage(caught)))').length - 1).toBe(2);
    expect(screen).toContain('testID="profile-blocked-report-error"');
  });
});
