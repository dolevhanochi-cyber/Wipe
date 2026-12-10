#!/usr/bin/env node
// L-14 orphan sweep for the public `photos` bucket (and, with --bucket quarantine, the private
// `quarantine` bucket, M-9). Manual, never scheduled.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup-orphan-photos.mjs
//   ... --older-than-hours 48 --limit 100        (dry run, lists only)
//   ... --apply                                  (removes the listed files)
//   ... --log path/to/file.log                   (default: orphan-sweep-<UTC time>.log)
//   ... --bucket quarantine                      (files whose photo row is gone, e.g. after an account purge)
//
// Needs the migration 20261210120000_orphan_photo_objects.sql (quarantine: 20261213110000_photo_quarantine.sql).
// Removing files for good is NOT approved yet: do not run --apply without Dolev's approval. The service key
// comes from the environment only. It is never read from a file and never printed.
// Dry run is the default. Removal goes through the Storage API, not SQL.
// L-16: with --apply each candidate is checked again (still no public.photos row)
// right before removal, and every line is also written to the log file.

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULTS = { olderThanHours: 24, limit: 200 };

// bucket → [list function, prefix a photos.storage_path has for a file of that bucket]
export const BUCKETS = {
  photos: { rpc: 'orphan_photo_objects', prefix: '' },
  quarantine: { rpc: 'orphan_quarantine_objects', prefix: 'quarantine/' },
};

export function parseArgs(argv) {
  const options = {
    apply: false,
    olderThanHours: DEFAULTS.olderThanHours,
    limit: DEFAULTS.limit,
    logFile: null,
    bucket: 'photos',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--older-than-hours') options.olderThanHours = Number(argv[(i += 1)]);
    else if (arg === '--limit') options.limit = Number(argv[(i += 1)]);
    else if (arg === '--log') options.logFile = argv[(i += 1)] ?? '';
    else if (arg === '--bucket') options.bucket = argv[(i += 1)] ?? '';
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isFinite(options.olderThanHours) || options.olderThanHours < 1) {
    throw new Error('--older-than-hours must be a number, at least 1.');
  }
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 1000) {
    throw new Error('--limit must be a whole number from 1 to 1000.');
  }
  if (!Object.hasOwn(BUCKETS, options.bucket)) throw new Error('--bucket must be photos or quarantine.');
  if (options.logFile === '') throw new Error('--log needs a file path.');
  return options;
}

export function defaultLogFile(now = new Date()) {
  return `orphan-sweep-${now.toISOString().replace(/[:.]/g, '-')}.log`;
}

/** true: a row still points at the file. false: none does. null: the check failed. */
export async function rowStillExists(supabase, name, prefix = '') {
  try {
    const { data, error } = await supabase.from('photos').select('id').eq('storage_path', `${prefix}${name}`).limit(1);
    if (error) return null;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return null;
  }
}

export async function sweep({ argv, env, createClient, log: print = console.log, now = new Date() }) {
  const options = parseArgs(argv);
  const logFile = options.logFile ?? defaultLogFile(now);
  const log = (line) => {
    print(line);
    appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  };
  const target = BUCKETS[options.bucket];
  log(`Sweep of ${options.bucket} ${options.apply ? 'APPLY' : 'dry run'}, older than ${options.olderThanHours}h, limit ${options.limit}.`);
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.');

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc(target.rpc, {
    older_than: `${options.olderThanHours} hours`,
    max_rows: options.limit,
  });
  if (error) throw new Error(`Could not list orphans: ${error.message}`);
  const names = (data ?? []).map((row) => row.name);
  log(`${names.length} orphan file(s) in ${options.bucket} older than ${options.olderThanHours}h.`);
  for (const name of names) log(`  ${name}`);

  if (!options.apply) {
    log(`Dry run. Nothing was removed. Pass --apply to remove these files. Log: ${logFile}`);
    return { listed: names.length, removed: 0, kept: 0, logFile };
  }
  if (names.length === 0) {
    log(`Nothing to remove. Log: ${logFile}`);
    return { listed: 0, removed: 0, kept: 0, logFile };
  }

  // L-16. A row may have appeared since the list was read. Check each one again.
  const confirmed = [];
  let kept = 0;
  for (const name of names) {
    const exists = await rowStillExists(supabase, name, target.prefix);
    if (exists === false) {
      confirmed.push(name);
    } else {
      kept += 1;
      log(`  KEEP ${name} (${exists ? 'a row points at it now' : 'the re-check failed'})`);
    }
  }
  if (confirmed.length === 0) {
    log(`Removed 0 file(s). Kept ${kept}. Log: ${logFile}`);
    return { listed: names.length, removed: 0, kept, logFile };
  }

  const { data: removed, error: removeError } = await supabase.storage.from(options.bucket).remove(confirmed);
  if (removeError) {
    log(`Could not remove files: ${removeError.message}`);
    throw new Error(`Could not remove files: ${removeError.message}`);
  }
  const count = Array.isArray(removed) ? removed.length : 0;
  for (const item of removed ?? []) log(`  REMOVED ${item.name}`);
  log(`Removed ${count} file(s). Kept ${kept}. Log: ${logFile}`);
  return { listed: names.length, removed: count, kept, logFile };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createClient } = await import('@supabase/supabase-js');
  try {
    await sweep({ argv: process.argv.slice(2), env: process.env, createClient });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
