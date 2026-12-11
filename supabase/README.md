# Migrations

Nothing in this folder is applied by the app. Apply the files in `migrations/` one at a time with `apply_migration`, and check `list_migrations` after each file. Do not use `supabase db push`. Production versions differ from these filenames.

Production is behind these unapplied files. Ship them in this order. Do not apply `220000` in the first pass.

1. Apply `170500` through `210000` one file at a time with `apply_migration`, and run `list_migrations` after each file: `20261204170500`, `20261204170600`, `20261205101200`, `20261205110000`, `20261205120000`, `20261205130000`, `20261205140000`, `20261205150000`, `20261205160000`, `20261205170000`, `20261205180000`, `20261205190000`, `20261205200000`, `20261205210000`.
2. Deploy `strip-photo-exif`. Then check a call with no session returns 401, a disallowed Origin is rejected, and an unknown bucket returns 400.
3. Apply `20261205230000_avatar_ref_unique_paths.sql` and run `list_migrations`.
4. Apply `20261205220000_upload_staging.sql` and, in the same window, ship the frontend with `exifServerStripRequired` on. That flag-on build needs its own security review and a recorded hash before the window.
5. Check the storage policies, a GPS photo is served from the new path without GPS, a direct client upload to `photos` returns 403, and the deployed function and the flag-on build match the reviewed hashes.

Rollback of the staging window: turn the flag off, then run the `220000` down. That down restores client writes and does not delete the bucket. Remove `upload-staging` later through the Storage API, only with approval.

`20261205101200` checks that `public.stage_config` exists and stops if `20261204170500` and `20261204170600` have not been applied. `20261205150000` checks that `photos.hidden_at` and `profiles.deletion_requested_at` exist.

Each of these files has a matching `rollback/<name>.down.sql`. Roll them back in reverse order. The rollbacks do not delete existing profile or photo rows.

`account_purge_enabled` stays false. `purge_expired_accounts` deletes nothing while that flag is off, and it is not scheduled.

## Orphan photo sweep (L-14, code only)

`20261210120000_orphan_photo_objects.sql` adds `public.orphan_photo_objects(older_than, max_rows)`. It only lists files in the `photos` bucket that no `public.photos` row points at, older than the threshold (24 hours by default, 1 hour minimum), and only `service_role` can run it. `rollback/20261210120000_orphan_photo_objects.down.sql` drops it.

It is **not part of the ship order above**, is not applied, and nothing schedules it. `scripts/cleanup-orphan-photos.mjs` runs it by hand with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the environment. It is a dry run unless you pass `--apply`, and removal goes through the Storage API. With `--apply` it checks each file again (still no `public.photos` row) right before removing it, and keeps any file whose check fails. Every line also goes to a log file (`--log <path>`, default `orphan-sweep-<UTC time>.log`, ignored by git). Applying the migration and running the script with `--apply` both need Dolev's approval through Wipe.

## Wow (decision 25, code only)

`20261211120000_wow.sql` adds `public.wows`, `photos.wow_count`, `profiles.wow_unlocked_at`, and the RPCs `public.give_wow(target)` and `public.wow_status()`. The database enforces the unlock (first silver ever, set by a trigger on the stage change, never by the user), `wow_daily_limit` = 3 per Israel day, one wow per photo per giver, no wow on your own, a deleted, hidden or blocked-pair photo, an unverified email, and no undo (no delete grant). The owner gets a `wow_received` notice, grouped per photo inside 60 minutes. `wow_points` / `effective_likes` are for the stage job and are not granted to clients. Not applied. The client flag `wowEnabled` stays false until it is. `rollback/20261211120000_wow.down.sql` drops it and refuses to run while wow notices exist.

## Reactions (decision 27, code only)

`20261211130000_reactions.sql` adds `public.reactions` (one row per photo and user), public `photos.reaction_counts`, a private per-minute log, and `public.set_reaction(target, chosen)` (null removes). The database enforces faces 1-6 and 8 only (7 is the wow), no reaction on your own, a deleted, hidden or blocked-pair photo, a verified email, 30 changes a minute, and `reactions_enabled`. Nobody, the owner included, can read who reacted: RLS returns only the caller's own row. The owner gets one `reaction_digest` notice per photo per Israel day, with no name. Reactions never touch likes, wows, stages or the bin. Not applied. The client flag `reactionsEnabled` stays false until it is. `rollback/20261211130000_reactions.down.sql` drops it.

## Recycle bin (decision 23, code only)

`20261211140000_recycle_bin.sql` adds the public timer `photos.bin_entered_at` / `bin_ends_at` and, in owner-only `photo_private`, `likes_at_bin_entry`, `bin_return_goal` (R), `bin_wows` and `bin_trips`. The stage enum is not touched (an enum value cannot be dropped, so it would have no clean rollback). It also rewrites `apply_vote` (no new wipe down in the bin: `vote_down_bin`), `vote_counters` (wipe downs stay frozen in the bin), `weekly_photo_board` (bin photos are out), `give_wow` (a wow in the bin is stored `in_bin` and adds to `bin_wows`) and `set_reaction` (`reaction_in_bin`). A client cannot upload straight into the bin. **Not built:** the stage job that moves a photo into the bin at 12 hours, returns it at R, sends the 6-hour notice and deletes it at 48 hours. Until it exists no photo enters the bin, so the tab is empty. The rollback refuses to run while a photo is in the bin. Not applied. The client flag `recycleBinEnabled` stays false until it is.

`20261212110000_v73_security_fixes.sql` (v7.3, reviewed) adds the I-1 counters guard and the L-17 / L-18 fixes.

### Rollback order (מגן I-2)

Rollbacks always run newest first, the reverse of the apply order. For v7.3 + v7.4 that is 4, 3, 2, 1:

1. `rollback/20261212110000_v73_security_fixes.down.sql` **first**. Its guard trigger depends on the bin columns, and the earlier downs put back a `give_wow` without the writer flag, which the guard would then block.
2. `rollback/20261211140000_recycle_bin.down.sql`
3. `rollback/20261211130000_reactions.down.sql`
4. `rollback/20261211120000_wow.down.sql`

Anything newer is rolled back before step 1, newest first: v7.5.1 `20261213120000_bin_job_together`, `20261213110000_photo_quarantine`, then v7.5 `20261212150000_weekly_stars`, `20261212140000_stage_expiry`, `20261212130000_stage_job`, `20261212120000_adjustable_thresholds`. `tests/rollback-chain.mjs` checks this order and fails otherwise.

### Rollback force (מגן L-24)

A rollback that would lose state aborts, unless the force is set **in the same transaction**:

```sql
begin;
set local wipe.rollback_force = 'on';
-- then the contents of the rollback file (its own `begin` only warns; its `commit` ends the transaction)
```

Never set `wipe.rollback_force` at session level (a plain `SET` without `LOCAL`): it would stay on for every later rollback in that session. As a second line of defense every rollback that reads it ends with `select set_config('wipe.rollback_force', 'off', false)` before its `commit`. `src/lib/rollback-chain.test.ts` fails on any session-level set and on a rollback without the reset, and `tests/security-v73.mjs` checks that no force is left after a forced rollback.

### v7.5 (not applied)

Apply in this order, each in its own transaction: `20261212120000_adjustable_thresholds`, `20261212130000_stage_job`, `20261212140000_stage_expiry`, `20261212150000_weekly_stars`.

- `20261212120000_adjustable_thresholds.sql`: S, B, R, gold, star and M from the active voters (decisions 23, 37, 50), locked on each photo at upload in `photo_private.thresholds`; wow caps and the bin R use the locked values. Client flag `adjustableThresholdsEnabled`.
- `20261212130000_stage_job.sql`: `private.run_stage_job()` every 5 minutes (pg_cron), off behind `stage_job_enabled`. It only promotes, opens danger, moves to and from the bin, and queues failures; it deletes nothing. It runs only in a service context (`private.require_job_context()`: no user or anon JWT, מגן I-3), and the I-1 guard's no-flag pass now needs that same context.
- `20261212140000_stage_expiry.sql`: `private.run_stage_expiry()`, off behind `stage_expiry_enabled`. Soft-deletes queued photos (`deleted_at`) only; no file is removed and no row is deleted.
- `20261212150000_weekly_stars.sql`: weekly boards by this week's likes only, reset 00:00 Israel time on `weekly_reset_dow`, hourly archive and crowns. Client flag `weeklyStarsEnabled`.

Each has a rollback that refuses to lose state unless the force is set in the same transaction (see "Rollback force", v7.5.1 below).

### v7.5.1 (not applied)

- `20261213110000_photo_quarantine.sql` (מגן M-9). `private.run_stage_expiry` only sets `photos.deleted_at`; the file used to stay readable in the public `photos` bucket. Now a private bucket `quarantine` exists (jpeg, 5 MB, **no policy for any client role**; it cannot be deleted, `storage.protect_delete`) and the Edge Function `supabase/functions/quarantine-photos` moves the file of each soft-deleted photo there with the Storage move API (same key, `destinationBucket`), then calls `public.photo_quarantined()`, which sets `photos.storage_path = 'quarantine/<old path>'` and `photo_private.quarantined_at / quarantine_from`. The two RPCs it uses (`photos_pending_quarantine`, `photo_quarantined`) and `orphan_quarantine_objects` are service_role only and start with `private.require_job_context()` (I-3). **Nothing deletes anything:** no file, row or bucket.
  - **Guard.** `product_config.photo_quarantine_enabled` (default false) means "the mover is deployed and scheduled". A CHECK constraint refuses `stage_expiry_enabled = true` without it, `run_stage_expiry` skips (`quarantine_off`) while it is off and (`quarantine_backlog`) while any soft-deleted photo has waited over 1 hour in the public bucket, and the flag can only be turned on while a private `quarantine` bucket exists. Tested in `tests/quarantine.mjs`.
  - **Not deployed.** The function is not deployed or scheduled by this change. It needs a caller every 5 minutes: since v7.5.2 that is the pg_cron job `wipe-quarantine-photos` from `20261214120000_cron_secret_invocations.sql` (scheduled by the explicit step `private.schedule_edge_function_jobs()` since v7.7), authenticated with the CRON_SECRET from Vault (L-26, see "One-time Vault setup" below), not the service role key. Deploying it and the Vault setup need Dolev's approval before turning `photo_quarantine_enabled` on.
  - **TODO, needs Dolev's approval, not built:** removing quarantined files for good (a retention period, then a Storage API remove). Until then they are kept, private. `scripts/cleanup-orphan-photos.mjs --bucket quarantine` lists (dry run by default) the files whose photo row is gone.
  - **Account deletion (decision 41, `purge_expired_accounts`, off and not scheduled).** Checked: the purge deletes `auth.users`, which cascades to `photos` and `photo_private`, **including soft-deleted and quarantined rows** (tested). What it does **not** do: remove any file, in either bucket, so after a purge the files of that account become orphans (in `photos` as before, in `quarantine` as `orphan_quarantine_objects()`). SQL cannot remove files, and removing them needs the approval above, so this was documented first (v7.5.1); **v7.5.2 fixes it, see "v7.5.2" below (the text that follows is the v7.5.1 state)**: **before `account_purge_enabled` is turned on**, run the orphan sweep for both buckets (`--bucket photos`, `--bucket quarantine`) once deletion is approved. Also a photo of an account that is waiting for its purge stays in whichever bucket it was in; a live photo is public by design.
  - **Rollback.** Refuses while the expiry is on, a photo is quarantined, or a soft-deleted photo is still in the public bucket; with the force on it restores the v7.5 `run_stage_expiry`. It never deletes the bucket or a file.

- `20261213120000_bin_job_together.sql` (מגן L-22). `product_config.recycle_bin_client_live` is the database's record that the client build with `recycleBinEnabled = true` is live, and `CHECK (recycle_bin_client_live = stage_job_enabled)` keeps it equal to the stage job flag. Neither can be on without the other; set both in ONE `update`. Tested in `tests/bin-job-together.mjs`. The client side of the same rule: `recycleBinEnabled` stays false until that build ships (`src/lib/product-config.ts`), and the bin screen hides itself for the session if the bin columns are missing (L-21, `src/lib/bin-schema.ts`).

### Flag order (v7.5.1)

Turn on, in this order; turn off in the reverse order. Each step is a separate `update public.product_config set …` and the database refuses the steps it enforces (quarantine before expiry, job and client bin together).

1. Apply the migrations in order (they are all unapplied). Deploy and schedule `quarantine-photos` (needs Dolev's approval, see above). Then `photo_quarantine_enabled = true` (only with a private `quarantine` bucket).
2. Ship the client build with `recycleBinEnabled = true`, then in ONE statement `stage_job_enabled = true, recycle_bin_client_live = true` (L-22).
3. Last: `stage_expiry_enabled = true`. The database enforces step 1 for it (CHECK `product_config_expiry_needs_quarantine`). Step 2 is not enforced here and does not need to be: the job is what queues photos, so with no job the expiry has nothing to do.
4. `account_purge_enabled` is separate and stays off until file removal is approved. Since v7.5.2 it cannot be turned on without `account_file_purge_enabled` (see below).

Off: `stage_expiry_enabled`, then both of `stage_job_enabled` and `recycle_bin_client_live` together, and `photo_quarantine_enabled` last (it cannot go off while the expiry is on).

### v7.5.2 (not applied; מגן M-10, L-26, L-27)

Branch `cursor/wipe-v7.5.2-account-purge`. Code only, prepared before account deletion is ever turned on. Nothing is applied, deployed or scheduled by the app, and no secret is in the repo.

**M-10, account deletion also deletes the files** (`20261214110000_account_file_purge.sql`, `supabase/functions/purge-account-files`).

- `purge_expired_accounts()` deletes the account exactly as before and, **in the same statement**, writes the purged user id into `private.account_file_purge_queue`. It does nothing (returns 0) unless `account_purge_enabled` **and** the new `account_file_purge_enabled` are on, and now starts with `private.require_job_context()`. It is still not scheduled.
- A CHECK (`product_config_purge_needs_file_purge`) refuses `account_purge_enabled = true` without `account_file_purge_enabled = true`: an account can no longer be purged without its files being queued for removal. Both default to false.
- The Edge Function `purge-account-files` (service role, Storage API) claims queued ids with `account_file_purge_claim()` and, for each id, **lists and removes every object under `<uid>/` in the buckets `photos`, `avatars`, `quarantine` and `upload-staging`** (only those four), then calls `account_file_purge_done()` (counts only) or `account_file_purge_failed()`.
  - It first asks `account_file_purge_enabled()`; unless the database returns exactly `true` it does nothing (no claim, no list, no remove).
  - It validates the id as a UUID, lists with `limit 100` pages following folders, never trusts the listing (every name must be one plain segment, every key must start with `<uid>/`, the slash included, so uid `abc` never matches `abcd/`), removes in batches of 100, then lists again (up to 5 passes) because a delete shifts the offsets.
  - Idempotent and retry-safe: a second run finds nothing; a failed batch leaves the row open; a claim is a 15 minute lease; after 10 failed attempts a row is left for a human (`account_file_purge_status()` shows pending / stuck / done counts).
  - It logs counts per bucket and a shortened id (first 8 characters). Never a file name or a whole id.
  - **`upload-staging` is included** (Wipe's answer to question 3): `PURGE_BUCKETS` is `photos`, `avatars`, `quarantine`, `upload-staging`. Same flags, same `<uid>/` prefix boundary (uid `abc` never matches `abcd/`), same idempotency. Staged files are unfinished uploads of the deleted account, so after the purge they would be orphans too.
  - **The orphan sweep (`scripts/cleanup-orphan-photos.mjs`) is unchanged.** It decides "orphan" by a missing `public.photos` row. Staged files have no photo row by design (they are uploads that have not been published yet), so that rule would list live staged uploads as orphans. The account purge does not have this problem because it acts on the folder of a deleted account, not on the file's row.
- **Quarantine retention is not decided, so nothing deletes by age.** `product_config.quarantine_retention_days` (integer, **NULL by default = keep forever**, CHECK >= 1) is only a place to record Dolev's decision. No code reads it. Quarantined files of a live account are kept until the account is purged. Building the age-based removal needs the number and Dolev's approval.

**L-26, CRON_SECRET from Vault** (`20261214120000_cron_secret_invocations.sql`, `functions/_shared/cron-auth.ts`).

- Both scheduled functions (`quarantine-photos`, `purge-account-files`) now accept only the header `x-cron-secret`, compared in constant time with the Edge Function secret `CRON_SECRET` (missing or under 32 characters: nothing is allowed; since v7.7 every refusal, including a missing secret, is the same 401 so the answer does not reveal whether the secret is set). The old `Authorization: Bearer <service role key>` check is gone. The service role key is still injected into the functions by Supabase, only for Storage access; it is never stored in the database, Vault or a cron command.
- The database side: `private.call_edge_function(name)` reads `wipe_cron_secret` and `wipe_functions_base_url` from `vault.decrypted_secrets` at call time and posts with `net.http_post`. It does nothing if Vault, pg_net or either secret is missing, the secret is under 32 characters or the URL is not `https://…/functions/v1`; only the two function names are allowed. Two jobs (since v7.7 NOT scheduled by applying the migration: run `select private.schedule_edge_function_jobs();` by hand, from `20261217120000_cron_schedule_explicit.sql`, once Dolev approves): `wipe-quarantine-photos` every 5 minutes (only while `photo_quarantine_enabled`) and `wipe-account-file-purge` every 10 minutes (only while both purge flags are on). No existing migration stored or used a service key, so nothing else needed changing.

#### One-time Vault setup (for Dolev, NOT performed)

Needs Dolev's approval; run in the Supabase SQL editor and CLI of project `zzrmqcyciiucdwgyehfn`. Replace `<random secret>` with a long random value (at least 32 characters, for example the output of `openssl rand -hex 32`) and never paste it into the repo or a chat.

1. Create the secret in Vault: `select vault.create_secret('<random secret>', 'wipe_cron_secret');` and the base URL: `select vault.create_secret('https://zzrmqcyciiucdwgyehfn.supabase.co/functions/v1', 'wipe_functions_base_url');`
2. Give the same value to the functions: `supabase secrets set CRON_SECRET=<random secret> --project-ref zzrmqcyciiucdwgyehfn`.
3. Deploy: `supabase functions deploy quarantine-photos --no-verify-jwt --project-ref zzrmqcyciiucdwgyehfn` and the same for `purge-account-files` (`--no-verify-jwt` because pg_cron has no user JWT; the function checks the secret itself).
4. Make sure the `pg_net` and `pg_cron` extensions are on (Database, Extensions). The migration only schedules when pg_cron is available.
5. Rotate: `select vault.update_secret((select id from vault.secrets where name = 'wipe_cron_secret'), '<new secret>');` then `supabase secrets set CRON_SECRET=<new secret>`. Until both match, the calls get 401 and nothing happens.

#### Locked thresholds backup (מגן L-28, L-29)

`public.locked_thresholds_backup` exists **only** if `rollback/20261212120000_adjustable_thresholds.down.sql` was run while some photos had locked thresholds (QA round 21 (c)); a project that never rolled that migration back does not have it. It holds `photo_id`, the locked `thresholds` json and `saved_at`: no user data, but per-photo state.

- **Access (L-28).** RLS is enabled **and forced**, there is no policy, and all privileges are revoked from `public`, `anon` and `authenticated`: no client can read or write it, and not even the table owner's own queries skip RLS. Tested in `tests/reapply.mjs` and by a static check in `src/lib/rollback-chain.test.ts`.
- **When it is dropped (L-29).** Automatically, and only by re-applying `20261212120000_adjustable_thresholds.sql`: that migration copies each saved value back into `photo_private.thresholds` (only where the photo has none now) and then drops the table. Nothing else drops it. If 120 is rolled back and not re-applied, the table stays indefinitely; running the rollback again only refreshes the rows.
- **Manual cleanup**, only after Dolev decides the rollback is final (120 will not be re-applied, or its re-apply already ran, in which case the table is already gone). Check first, then drop; both run in the SQL editor and are **not run by anyone automatically**:

```sql
select to_regclass('public.locked_thresholds_backup') as exists_now;
select count(*) as rows_saved, min(saved_at) as oldest, max(saved_at) as newest
from public.locked_thresholds_backup;

-- the cleanup (irreversible: the saved locked thresholds are lost):
drop table if exists public.locked_thresholds_backup;
```

**Flags for v7.5.2.** `account_file_purge_enabled` first (after the function is deployed and the Vault setup is done), then `account_purge_enabled` (the CHECK enforces the order). Turn off in the reverse order. Do not turn them on until Dolev approves account deletion, the deployment and the Vault setup. `purge_expired_accounts()` still has to be scheduled (or called) by a separate approved step.

**L-27, image cache.** `strip-photo-exif` now uploads the cleaned file with an explicit `cacheControl` of 600 seconds (10 minutes) instead of the Storage default of 3600 (leaving it unset kept a deleted or quarantined photo readable from the CDN for up to an hour); see `IMAGE_CACHE_SECONDS` in `functions/strip-photo-exif/strip-bytes.ts`.

### v7.5.3 (not applied; מגן M-11, L-30 to L-34, I-7, I-8, I-9)

Branch `cursor/wipe-v7.5.2-account-purge`, new commits on top of the pushed v7.5.2 (`25dcb23`, tree `c5749bb`). מגן gave GO on the v7.5.2 code and **NO-GO on turning account deletion on**. Code only. Every flag stays off. Nothing is applied, deployed or scheduled, and no secret is in the repo. New migrations are new files; the only edit to an already pushed file is the rollback of `20261214110000_account_file_purge.sql` (L-34, it only adds a refusal, see below).

| Item | What |
|---|---|
| **M-11** | `upload-staging` is in the account file purge (`PURGE_BUCKETS` = photos, avatars, quarantine, upload-staging), same flags and same `<uid>/` prefix. New `20261215110000_staging_sweep_report.sql`: `public.old_upload_staging_objects(older_than, max_rows)` **lists** staged files older than a threshold (minimum 1 hour, default 24 hours). `scripts/report-staging-sweep.mjs` prints that list and **refuses `--apply`**. Nothing removes staged files. |
| **L-31** | The purge **fails closed**: if a listing under `<uid>/` has an unusual name (slash, `..`, control character) or a folder deeper than `MAX_DEPTH` (4), nothing is removed in that bucket, the account stays queued and is recorded as failed (`<bucket>_unsafe_path`). |
| **L-32** | `20261215120000_file_purge_claim_flag.sql`: `account_file_purge_claim()`, the gate `account_file_purge_enabled()` and the cron wrapper depend **only on `account_file_purge_enabled`**. `purge_expired_accounts()` still needs both flags. So turning the account purge off does not strand files of accounts already purged. |
| **L-30** | `20261215130000_ops_alerts.sql`: `private.ops_alerts` (one open alert per kind) and `public.ops_alerts_open()` (service context only). When a scheduled call is wanted and `pg_net` is not installed, `private.call_edge_function` records `pg_net_missing` (missing Vault secrets: `cron_secrets_missing`). **It does not install pg_net**; only Dolev can approve that. |
| **L-33** | Same migration: `private.check_account_file_purge_alerts()` records `account_file_purge_stuck` while an account failed 10 times and is not done, and resolves it when none is left. It runs from the scheduled purge call. |
| **I-8** | `20261215140000_queue_row_retention.sql`: `product_config.account_file_purge_queue_retention_days` (NULL by default = keep forever). `public.account_file_purge_queue_cleanup()` deletes only **finished** rows older than the retention, never open or stuck ones; manual, not scheduled. |
| **I-9** | `20261215150000_private_schema_usage.sql`: `revoke usage on schema private from anon, authenticated`. Checked in PGlite: the RLS policies on photos, profiles and photo_private that call `private.owner_is_pending` / `private.is_blocked_pair` give the same results before and after; a direct call of a private helper by a client is refused. The client never uses the private schema. |
| **L-34** | The rollback `20261214110000_account_file_purge.down.sql` also refuses while `account_purge_enabled` or `account_file_purge_enabled` is on. The L-24 transaction-local force still overrides it. |

**Rollback order (newest first):** `private_schema_usage → queue_row_retention → ops_alerts → file_purge_claim_flag → staging_sweep_report → cron_secret_invocations → account_file_purge → …` (asserted by `tests/rollback-chain.mjs`).

**Alerts are rows, not messages.** Nothing sends an email or a notification. Someone has to read `select * from public.ops_alerts_open();` (service context) or a dashboard built on it.

**Cache:** `wipe-shell-v65d`.

### v7.5.4 (not applied; L-35, I-11, I-10, I-8, B-1)

Branch `cursor/wipe-v7.5.2-account-purge`, new commits on top of v7.5.3 (`e748f62`, tree `925235b1`). Code only. Every flag stays off. Nothing is applied, deployed or scheduled, and no secret is in the repo.

| Item | What |
|---|---|
| **L-35** | `20261214110000_account_file_purge.down.sql`: the check "a flag is on" **no longer has any override**, not even the L-24 force. The force still covers the "files are still pending" check, nothing else. Reason: the force exists so that a rollback can run in an emergency; turning the flags off first is one `update` and is always possible, and a rollback that runs while a flag is on would drop the queue and the claim functions under a live purge. A second force variable would be one more thing to leave set. So the safer option is: always refuse while a flag is on. |
| **I-11** | `20261216110000_guard_counters_definer.sql`: `public.photos_guard_counters()` is `SECURITY DEFINER` with `set search_path = ''`; execute is revoked from public, anon and authenticated. **Side finding:** inside a definer function `current_user` is the owner, so the `current_user` test of `private.job_context()` was always true and a request with no claims (role `anon`, no `sub`) would have passed. The same migration makes `job_context()` also refuse when the `role` setting is `anon` or `authenticated` (PostgREST sets it with `SET LOCAL ROLE`, and it survives a definer call). That hardens every service-only RPC that calls `require_job_context()`. Rollback restores both functions. Test: `tests/guard-counters.mjs`. |
| **I-8** | `20261216120000_queue_retention_default.sql`: `account_file_purge_queue_retention_days` defaults to **30** (was NULL) and the existing config row is set to 30 if it was NULL. **Nothing is deleted by this**: the cleanup `public.account_file_purge_queue_cleanup()` is manual, service-only, not scheduled, and only deletes finished (DONE) rows older than the retention; open or stuck rows are never deleted. Set the value to NULL to keep everything forever. Rollback: default and a value of exactly 30 go back to NULL (the side that keeps more); a custom value stays. |
| **I-10** | `20261216130000_ops_alerts_admin.sql`: `public.admin_ops_alerts()` returns the **open** alerts (same five columns as `ops_alerts_open()`) to a signed-in **admin** only. The check is on the server: `auth.uid()` must exist and `public.is_admin()` must be true, otherwise `ops_alerts_admin_only` (42501). Execute is granted to `authenticated` only (not anon, not service_role). It is `SECURITY DEFINER`, `STABLE`, empty `search_path`, and read-only: the table stays closed to clients and there is no resolve / delete call. `ops_alerts_open()` stays service-only. The app: `/ops-alerts` (admin screen, linked from the admin reports screen; non-admins are redirected and the RPC is not even called, but the server would refuse anyway). Access control is the admin role (`public.admins`), so no new flag; nobody becomes an admin because of this change and no user is created. Test: `tests/ops-alerts-admin.mjs`, `src/lib/ops-alerts.test.tsx`. |
| **B-1** | (app only) the like count on a photo tile in `profile.tsx` and `stars.tsx` is a dark pill with white text (`src/constants/photo-scrim.ts`): 9.95:1 over a pure white photo (was about 1.1:1), 14.5:1 over mid grey. The colours are fixed, not theme tokens. Test: `src/constants/photo-scrim.test.ts`. |

**Rollback order (newest first):** `ops_alerts_admin → queue_retention_default → guard_counters_definer → private_schema_usage → queue_row_retention → ops_alerts → file_purge_claim_flag → staging_sweep_report → cron_secret_invocations → account_file_purge → …` (asserted by `tests/rollback-chain.mjs`).

**Enable order for the account purge (when Dolev approves it; both flags are off and stay off in this build):**

1. Deploy the functions, do the Vault setup, and make sure `pg_net` is installed (each needs Dolev's approval).
2. Turn on **`account_file_purge_enabled` first**. This only lets the file purge run for accounts that are already queued; with `account_purge_enabled` still off, no new account is queued.
3. **Verify** before going on: `select * from public.ops_alerts_open();` (service context) or the `/ops-alerts` admin screen shows no `pg_net_missing` / `cron_secrets_missing` / `account_file_purge_stuck`; a dry run of the purge on a test account removes only that account's files; `account_file_purge_queue` rows end up DONE.
4. Only then turn on **`account_purge_enabled`** (a CHECK refuses it while `account_file_purge_enabled` is off).
5. Turn off in the reverse order: `account_purge_enabled` first, then `account_file_purge_enabled` (the file purge keeps draining already queued accounts as long as its own flag is on, L-32). The down migration of the account file purge refuses while either flag is on (L-35).

**Cache:** `wipe-shell-v65e`.
