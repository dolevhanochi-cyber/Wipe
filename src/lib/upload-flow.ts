/**
 * F03 (usability review 11.12): publishing is two steps. Pick a photo, then a confirm step with
 * the 24-hour goal and the rules box (upload.rules_check); the upload button stays off until it
 * is ticked. After success, "your photo is live" (upload.live_*).
 */
import type { UploadThresholds } from '@/lib/thresholds';

export type UploadStep = 'pick' | 'confirm' | 'live';

export function uploadStep(state: { uri: string | null; confirming: boolean; success: boolean }): UploadStep {
  if (state.success) return 'live';
  if (state.uri && state.confirming) return 'confirm';
  return 'pick';
}

/**
 * upload.you_have_24_sub and upload.live_sub say "100 in 24 hours". Show them only when those are
 * the real goals (decision 23 makes them adjustable); otherwise the numbered screen.upload_* lines.
 */
export function usesDefaultGoals(goals: Pick<UploadThresholds, 'newHours' | 's'>): boolean {
  return goals.newHours === 24 && goals.s === 100;
}
