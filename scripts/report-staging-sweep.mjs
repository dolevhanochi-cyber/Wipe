#!/usr/bin/env node
// v7.5.3 M-11: REPORT-ONLY sweep of old files in the private upload-staging bucket. Manual, never scheduled.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/report-staging-sweep.mjs
//   ... --older-than-hours 48 --limit 100
//
// There is deliberately no --apply: this script cannot remove anything, and passing --apply is an error.
// It calls public.old_upload_staging_objects (migration 20261215110000, service context only) and prints
// counts and names. The service key comes from the environment only; it is never read from a file or printed.

import { pathToFileURL } from 'node:url';

export const DEFAULTS = { olderThanHours: 24, limit: 200 };

export function parseArgs(argv) {
  const options = { olderThanHours: DEFAULTS.olderThanHours, limit: DEFAULTS.limit };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') throw new Error('report-staging-sweep is report-only: --apply is not supported.');
    else if (arg === '--older-than-hours') options.olderThanHours = Number(argv[(i += 1)]);
    else if (arg === '--limit') options.limit = Number(argv[(i += 1)]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isFinite(options.olderThanHours) || options.olderThanHours < 1) {
    throw new Error('--older-than-hours must be a number, at least 1.');
  }
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 1000) {
    throw new Error('--limit must be a whole number from 1 to 1000.');
  }
  return options;
}

export async function report({ argv, env, createClient, log = console.log }) {
  const options = parseArgs(argv);
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.');
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc('old_upload_staging_objects', {
    older_than: `${options.olderThanHours} hours`,
    max_rows: options.limit,
  });
  if (error) throw new Error(`Could not list staged files: ${error.message}`);
  const rows = data ?? [];
  log(`Report only: ${rows.length} file(s) in upload-staging older than ${options.olderThanHours}h. Nothing is removed.`);
  for (const row of rows) log(`  ${row.name}`);
  return { listed: rows.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createClient } = await import('@supabase/supabase-js');
  report({ argv: process.argv.slice(2), env: process.env, createClient }).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
