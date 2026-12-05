import { reportErrorMessage } from './report-errors';

describe('report errors', () => {
  test('names a duplicate and a rate limit, and keeps other failures generic', () => {
    expect(reportErrorMessage({ code: '23505', message: 'duplicate key value' })).toBe(
      'כבר דיווחתם על התמונה הזאת.',
    );
    expect(reportErrorMessage({ message: 'reports_one_per_photo' })).toBe(
      'כבר דיווחתם על התמונה הזאת.',
    );
    expect(reportErrorMessage({ message: 'report_hourly_limit' })).toBe(
      'הגעתם למכסת הדיווחים. נסו שוב מאוחר יותר.',
    );
    expect(reportErrorMessage({ message: 'report_daily_limit' })).toBe(
      'הגעתם למכסת הדיווחים. נסו שוב מאוחר יותר.',
    );
    expect(reportErrorMessage({ message: 'permission denied' })).toBe('משהו השתבש. נסו שוב.');
    expect(reportErrorMessage({ message: 'report_blocked' })).toBe('משהו השתבש. נסו שוב.');
    expect(reportErrorMessage({ message: 'report_blocked' })).not.toContain('report_blocked');
  });
});
