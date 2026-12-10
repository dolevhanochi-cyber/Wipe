import { useSyncExternalStore } from 'react';

import { PRODUCT_CONFIG } from '@/lib/product-config';

/**
 * מגן M-8: the launch build may go live before the v7.3 migrations, when
 * photos.wow_count, photos.reaction_counts and the reactions table do not exist yet.
 * If a read hits a missing column or table, the session falls back to the feed without
 * wow and reactions: one retry without those columns, and the wow and reaction buttons,
 * counts, reads and writes stay off until the next page load.
 */
let missing = false;
const listeners = new Set<() => void>();

// L-1 (QA): only these explicit PostgREST / Postgres codes mean "the column, table or function is not
// there". There is NO text matching: the message of the temporary 503 PGRST002 ("Could not query the
// database for the schema cache. Retrying.", returned while PostgREST reloads after a migration)
// contains "schema cache" too, and must never hide wow and reactions for the session.
//   42703 undefined column, 42P01 undefined table, PGRST204 column not found,
//   PGRST205 table not found, PGRST202 function not found.
const MISSING_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205', 'PGRST202']);

export function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; status?: unknown };
  if (e.status === 503) return false; // temporary: the server is busy or reloading its schema
  return typeof e.code === 'string' && MISSING_CODES.has(e.code);
}

/**
 * מגן L-21: the error names a recycle-bin column (photos.bin_entered_at / bin_ends_at, or the private
 * likes_at_bin_entry / bin_return_goal / bin_wows / bin_trips). Those belong to the bin migration,
 * not to the wow/reaction one, so they never mark the social schema as missing.
 */
export function isBinColumnError(error: unknown): boolean {
  if (!isMissingSchemaError(error)) return false;
  const e = error as { message?: unknown; details?: unknown; hint?: unknown };
  const text = [e.message, e.details, e.hint].filter((part): part is string => typeof part === 'string').join(' ');
  return /\b(bin_entered_at|bin_ends_at|bin_return_goal|bin_wows|bin_trips|likes_at_bin_entry)\b/.test(text);
}

export function markSocialSchemaMissing(): void {
  if (missing) return;
  missing = true;
  for (const listener of listeners) listener();
}

export function socialSchemaMissing(): boolean {
  return missing;
}

export function subscribeSocialSchema(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True once this session learned that the wow/reaction schema is missing. */
export function useSocialSchemaMissing(): boolean {
  return useSyncExternalStore(subscribeSocialSchema, socialSchemaMissing, socialSchemaMissing);
}

/**
 * M-8: runs a photos query that may select wow_count / reaction_counts. On a missing
 * column or table error it marks the session and retries once without those columns.
 * Never retries more than once, and any other error is passed on unchanged.
 */
export async function selectPhotosWithSocialFallback<R extends { error: unknown }>(
  run: (fields: string) => PromiseLike<R>,
  fields: (withoutSocial: boolean) => string[],
): Promise<R> {
  const socialWanted = (PRODUCT_CONFIG.wowEnabled || PRODUCT_CONFIG.reactionsEnabled) && !socialSchemaMissing();
  const first = await run(fields(false).join(', '));
  if (!first.error || !socialWanted || !isMissingSchemaError(first.error)) return first;
  // L-21: a missing bin column is not a social problem. Leave it to the bin fallback.
  if (isBinColumnError(first.error)) return first;
  markSocialSchemaMissing();
  return run(fields(true).join(', '));
}

/** Tests only. */
export function resetSocialSchemaForTests(): void {
  missing = false;
}

/** Run a wow or reaction read/write. Skipped (returns fallback) once the schema is known missing. */
export async function socialCall<T>(call: () => Promise<T>, fallback: () => T): Promise<T> {
  if (missing) return fallback();
  try {
    return await call();
  } catch (error) {
    if (isMissingSchemaError(error) && !isBinColumnError(error)) {
      markSocialSchemaMissing();
      return fallback();
    }
    throw error;
  }
}
