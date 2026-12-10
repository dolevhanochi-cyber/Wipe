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

Anything newer (v7.5: `20261212150000_weekly_stars`, `20261212140000_stage_expiry`, `20261212130000_stage_job`, `20261212120000_adjustable_thresholds`) is rolled back before step 1, in that order. `tests/rollback-chain.mjs` checks this order and fails otherwise.

### v7.5 (not applied)

Apply in this order, each in its own transaction: `20261212120000_adjustable_thresholds`, `20261212130000_stage_job`, `20261212140000_stage_expiry`, `20261212150000_weekly_stars`.

- `20261212120000_adjustable_thresholds.sql`: S, B, R, gold, star and M from the active voters (decisions 23, 37, 50), locked on each photo at upload in `photo_private.thresholds`; wow caps and the bin R use the locked values. Client flag `adjustableThresholdsEnabled`.
- `20261212130000_stage_job.sql`: `private.run_stage_job()` every 5 minutes (pg_cron), off behind `stage_job_enabled`. It only promotes, opens danger, moves to and from the bin, and queues failures; it deletes nothing. It runs only in a service context (`private.require_job_context()`: no user or anon JWT, מגן I-3), and the I-1 guard's no-flag pass now needs that same context.
- `20261212140000_stage_expiry.sql`: `private.run_stage_expiry()`, off behind `stage_expiry_enabled`. Soft-deletes queued photos (`deleted_at`) only; no file is removed and no row is deleted.
- `20261212150000_weekly_stars.sql`: weekly boards by this week's likes only, reset 00:00 Israel time on `weekly_reset_dow`, hourly archive and crowns. Client flag `weeklyStarsEnabled`.

Each has a rollback that refuses to lose state unless `set wipe.rollback_force = 'on'`.
