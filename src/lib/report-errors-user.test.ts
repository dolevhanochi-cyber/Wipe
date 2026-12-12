// @ts-nocheck
// v7.7.1 B28-2: a duplicate report on a user gets a user message, photo reports keep the photo one.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { t } from '@/i18n';
import { reportErrorMessage } from '@/lib/report-errors';

describe('B28-2: duplicate report on a user', () => {
  test('the reports_one_per_person index reads as a user duplicate, with or without a target', () => {
    const dup = { code: '23505', message: 'duplicate key value violates unique constraint "reports_one_per_person"' };
    expect(reportErrorMessage(dup)).toBe(t('report.duplicate_user'));
    expect(reportErrorMessage(dup, 'user')).toBe(t('report.duplicate_user'));
    expect(t('report.duplicate_user')).toBe('כבר דיווחתם על המשתמש הזה.');
    expect(t('report.duplicate_user')).not.toContain('התמונה');
  });

  test('a generic duplicate from a user report reads as a user duplicate', () => {
    expect(reportErrorMessage({ code: '23505', message: 'duplicate key value' }, 'user')).toBe(t('report.duplicate_user'));
  });

  test('photo reports keep the photo message', () => {
    expect(reportErrorMessage({ code: '23505', message: 'duplicate key value' })).toBe(t('report.duplicate'));
    expect(reportErrorMessage({ code: '23505', message: 'duplicate key value' }, 'photo')).toBe(t('report.duplicate'));
    // Before the migration a profile report falls back to a photo report; that duplicate is about the photo.
    expect(
      reportErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "reports_one_per_photo"' }, 'user'),
    ).toBe(t('report.duplicate'));
  });

  test('non-duplicates are unchanged for user reports', () => {
    expect(reportErrorMessage({ message: 'report_daily_limit' }, 'user')).toBe(t('report.rate_limited'));
    expect(reportErrorMessage({ status: 503, message: 'Service Unavailable' }, 'user')).toBe(t('err.generic'));
  });

  test('the other-profile screen maps its report errors as user reports', () => {
    const screen = readFileSync(join(__dirname, '..', 'app/(app)/(tabs)/u/[username].tsx'), 'utf8');
    // v7.8a rebase: both report paths go through profileReportErrorMessage, which maps with target 'user'.
    expect(screen.match(/setReportError\(profileReportErrorMessage\(caught\)\)/g)?.length).toBe(2);
    expect(screen).not.toMatch(/reportErrorMessage\(caught\)/);
    expect(screen).not.toMatch(/reportErrorMessage\(caught\)/);
  });
});
