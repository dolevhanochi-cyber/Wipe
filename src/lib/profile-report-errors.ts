import { t } from '@/i18n';
import { reportErrorMessage } from '@/lib/report-errors';

/**
 * B28-3: before migration 20261217150000 (profile reports) is applied, a person with no visible
 * photo cannot be reported at all (fileProfileReport throws `no_photo`), and retrying does not help.
 * Say the service is not ready (existing err.schema) instead of the generic "try again".
 * Everything else goes through reportErrorMessage(error, 'user') (B28-2: a duplicate user report
 * says so about the user).
 */
export function profileReportErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message === 'no_photo') return t('err.schema');
  return reportErrorMessage(error, 'user');
}
