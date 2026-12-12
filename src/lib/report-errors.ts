import { t } from '@/i18n';

function readError(error: unknown): { message: string; code: string } {
  if (typeof error === 'string') return { message: error, code: '' };
  if (typeof error === 'object' && error !== null) {
    const record = error as { message?: unknown; code?: unknown; details?: unknown };
    const parts = [record.message, record.details].filter(
      (part): part is string => typeof part === 'string',
    );
    return {
      message: parts.join(' '),
      code: typeof record.code === 'string' ? record.code : '',
    };
  }
  return { message: '', code: '' };
}

/**
 * Duplicate and rate-limited reports get their own sentence. Everything else stays generic.
 * B28-2: a duplicate on a report about a person (target 'user', or the reports_one_per_person
 * index) says so about the user, not about a photo.
 */
export function reportErrorMessage(error: unknown, target: 'photo' | 'user' = 'photo'): string {
  const { message, code } = readError(error);
  const text = `${code} ${message}`.toLowerCase();
  if (
    code === '23505' ||
    text.includes('reports_one_per_photo') ||
    text.includes('reports_one_per_person') ||
    text.includes('duplicate key')
  ) {
    if (text.includes('reports_one_per_person')) return t('report.duplicate_user');
    if (target === 'user' && !text.includes('reports_one_per_photo')) return t('report.duplicate_user');
    return t('report.duplicate');
  }
  if (text.includes('report_hourly_limit') || text.includes('report_daily_limit')) {
    return t('report.rate_limited');
  }
  if (text.includes('report_blocked')) return t('err.generic');
  return t('err.generic');
}
