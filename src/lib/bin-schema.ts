import { useSyncExternalStore } from 'react';

import { isBinColumnError } from '@/lib/social-schema';
import { PRODUCT_CONFIG } from '@/lib/product-config';

/**
 * מגן L-21: the recycle-bin client may go live before 20261211140000_recycle_bin.sql, when
 * photos.bin_entered_at / bin_ends_at and the private bin columns do not exist. Same idea as M-8:
 * the first read that hits a missing bin column marks the session, the bin tab and every bin
 * column and filter switch off until the next page load, and the feed is retried once without them.
 * Only a missing-bin-column error does this. Any other error is passed on unchanged.
 */
let missing = false;
const listeners = new Set<() => void>();

export function markBinSchemaMissing(): void {
  if (missing) return;
  missing = true;
  for (const listener of listeners) listener();
}

export function binSchemaMissing(): boolean {
  return missing;
}

/** The bin is on when the build flag is on and this session has not found the schema missing. */
export function binUiEnabled(): boolean {
  return PRODUCT_CONFIG.recycleBinEnabled && !missing;
}

export function subscribeBinSchema(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For the home tabs: false once this session learned the bin schema is missing. */
export function useBinUiEnabled(): boolean {
  return useSyncExternalStore(subscribeBinSchema, binUiEnabled, binUiEnabled);
}

/**
 * If the error is a missing bin column, hides the bin for the session and returns true.
 * Returns false for any other error (the caller then throws it as before).
 */
export function hideBinOnMissingSchema(error: unknown): boolean {
  if (!isBinColumnError(error)) return false;
  markBinSchemaMissing();
  return true;
}

/** Tests only. */
export function resetBinSchemaForTests(): void {
  missing = false;
}
