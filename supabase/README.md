# Migrations

Nothing in this folder is applied by the app. Apply the files in `migrations/` one at a time with `apply_migration`, and check `list_migrations` after each file. Do not use `supabase db push`. Production versions differ from these filenames.

Production is behind these unapplied files. Apply them in this order:

1. `20261204170500_locale_and_photo_views.sql`
2. `20261204170600_stage_config.sql`
3. `20261205101200_product_config.sql`
4. `20261205110000_open_beta_account.sql`
5. `20261205120000_report_autohide.sql`
6. `20261205130000_account_deletion.sql`
7. `20261205140000_upload_limits.sql`
8. `20261205150000_public_board.sql`
9. `20261205160000_report_limits.sql`
10. `20261205170000_avatar_ref.sql`
11. `20261205180000_pending_photos.sql`
12. `20261205190000_report_hourly.sql`
13. `20261205200000_blocks.sql`
14. `20261205210000_report_owner_block.sql`
15. `20261205220000_upload_staging.sql`

`20261205101200` checks that `public.stage_config` exists and stops if `20261204170500` and `20261204170600` have not been applied. `20261205150000` checks that `photos.hidden_at` and `profiles.deletion_requested_at` exist.

Each of these files has a matching `rollback/<name>.down.sql`. Roll them back in reverse order. The rollbacks do not delete existing profile or photo rows.

`account_purge_enabled` stays false. `purge_expired_accounts` deletes nothing while that flag is off, and it is not scheduled.
