# Wipe v7.1 release notes

Nothing in this file has been applied. Do not change the hosted Supabase project until QA says GO. Do not merge to `main`.

## Apply order

Production already has the migrations through `20261204170400_admin_badge_and_reports`. Ship the rest in this order. Do not apply `220000` during step 1.

1. Apply `170500` through `210000` one file at a time with `apply_migration`, and run `list_migrations` after each file before starting the next: `20261204170500_locale_and_photo_views.sql`, `20261204170600_stage_config.sql`, `20261205101200_product_config.sql`, `20261205110000_open_beta_account.sql`, `20261205120000_report_autohide.sql`, `20261205130000_account_deletion.sql`, `20261205140000_upload_limits.sql`, `20261205150000_public_board.sql`, `20261205160000_report_limits.sql`, `20261205170000_avatar_ref.sql`, `20261205180000_pending_photos.sql`, `20261205190000_report_hourly.sql`, `20261205200000_blocks.sql`, `20261205210000_report_owner_block.sql`.
2. Deploy `strip-photo-exif`. Then check a call with no session returns 401, a disallowed Origin is rejected, and an unknown bucket returns 400.
3. Apply `20261205230000_avatar_ref_unique_paths.sql` and run `list_migrations`.
4. Apply `20261205220000_upload_staging.sql` and, in the same window, ship the frontend with `exifServerStripRequired` on. That flag-on build needs its own security review and a recorded hash before the window. Do not turn the flag on in an earlier build.
5. Checks: the storage policies match the list below, a photo that had GPS is served from the new path without GPS, a direct client upload to `photos` returns 403, and the deployed function and the flag-on build match the reviewed hashes.

Rollback of that window: turn the flag off, then run the `220000` down. That down restores client INSERT and UPDATE and does not delete the bucket. `protect_buckets_delete` would reject a bucket delete and roll the whole down back. Remove `upload-staging` later through the Storage API, only with approval. `230000` can stay applied: `{id}/avatar` is still a valid avatar path.

Apply each file alone with `apply_migration`, then run `list_migrations` and confirm that file is the newest version before starting the next one. Do not use `supabase db push`. The versions recorded in production do not match these filenames, so a push would try to rebuild history.

`20261205101200` stops if `public.stage_config` is missing. `20261205150000` stops if `photos.hidden_at` or `profiles.deletion_requested_at` is missing. Each file has `rollback/<name>.down.sql`. Roll them back in reverse order, one file at a time, the same way.

## Email confirmation

SMTP must be set up before Confirm email. Do not switch Confirm email on as part of applying the migrations, and do not switch it on until custom SMTP is working. Supabase's built-in mailer only delivers to members of the Supabase organization, and only about 2 messages an hour ([Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp)). A new person who is not on that list would see "Email address not authorized" and could not sign up or reset a password.

The planned mailer is a free Wipe Gmail account and a Google app password. Create the account, turn on 2-step verification, and create an app password. Enter these in Supabase Auth → SMTP. Do not put the app password in this repo.

| Field | Value |
|---|---|
| Host | `smtp.gmail.com` |
| Port | `465` (SSL) or `587` (STARTTLS) |
| Username | the Wipe Gmail address |
| Password | the Google app password. This is a secret. It never goes in the repo. |
| Sender email | the same Gmail address |
| Sender name | `Wipe` |
| Minimum interval | 60 seconds, so one person cannot request a burst |

A personal Gmail account can send about 500 emails in a rolling 24-hour period. Google documents that limit at [Gmail sending limits](https://support.google.com/mail/answer/22839). That is enough for this beta and it is not a paid mailbox.

Send a test message to an address that is not a Supabase org member. Only after that message arrives, set Confirm email on (`mailer_autoconfirm` off). The secret and the dashboard stay out of this repo.

What happens to people who already have an account:

- Today the hosted project confirms new accounts by itself (`mailer_autoconfirm` is on). Those people already have `email_confirmed_at` set. Turning Confirm email on does not clear that timestamp. They stay confirmed. They sign in as they do now, and the app treats them as verified because `email_is_verified` and the client both read that timestamp.
- A person who signs up after the switch has no `email_confirmed_at` until they open the message. Supabase does not return a session. The app shows the existing "confirm your email" text and does not send them into the app.
- Vote, upload, and report all refuse an unconfirmed account, on the client and in the database. An existing confirmed account is not asked to confirm again.

## Turnstile

Cloudflare Turnstile is the free captcha. It is off unless `EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set. With no key, sign-up and sign-in work exactly as they do now.

The site key is public. The secret is not in the repo. The app sends the token on sign-up, sign-in, and password reset only when the site key exists, and Supabase checks it. That check is included with Auth. It is not a paid Turnstile plan and not a paid Supabase add-on.

Do not enable captcha (Turnstile) in the Supabase dashboard before `EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set in the build and that build is deployed. If the dashboard secret is on and the live build has no site key, sign-up, sign-in, and password reset fail.

Leaked-password protection stays off. Supabase documents it as a Pro plan feature, and this repo does not turn it on.

The free password rule is enforced in the app: at least 10 characters, at least one letter and one digit, and a small bundled list of common passwords. In the Supabase dashboard, on the free plan, set Authentication → Providers → Email → minimum password length to 10. If that screen offers a free letters-and-digits requirement, turn it on. Do not enable leaked-password protection. This note does not change the hosted project by itself.

## Reports

Chosen values, both in `PRODUCT_CONFIG` and in `product_config`:

- `report_daily_quota = 10`. A person can file ten reports between midnights in Asia/Jerusalem. That is enough to flag a bad evening and too small for a script to fill the queue. Parallel reports take an advisory lock so two requests cannot both slip past the count.
- `report_hourly_quota = 5`. The same person can file at most five reports in any rolling hour, so a burst cannot spend the whole daily quota in one minute.
- `report_min_account_age_hours = 24`. A confirmed account can report on day one, but those reports do not count toward the 3-report hide until the account is a day old. A new mailbox cannot hide someone else's photo on the day it is opened.
- Only an email-confirmed user can insert a report. `email_confirmed(uuid)` is the internal check and is not granted to anon or authenticated. `email_is_verified(uuid)` returns true only for the signed-in caller, so one user cannot ask whether someone else has confirmed.

## Photos and avatars

Avatar upload uses the same `preparePhotoJpeg` path as a feed photo, so EXIF and GPS are removed before the bytes are stored. Until `230000`, the profile stores `{user id}/avatar`, not an arbitrary URL. That check is `NOT VALID`, so existing rows are not scanned and no file is rewritten or deleted. `230000` also allows `{id}/<uuid>.jpg`, `.png`, or `.webp`, which is the path the strip function returns. `{id}/avatar` stays valid.

After a successful upload the app asks the free Edge Function `strip-photo-exif` to strip the stored object again. The function is in `supabase/functions/strip-photo-exif`. Its service-role key is injected by Supabase at deploy time and is not in the repo. `exifServerStripRequired` is false, so a missing or old function does not fail the upload: the device already stripped the file.

`strip-photo-exif` version 1, from commit `338684f`, is deployed in production. The version in `c7acee0` (fail closed for anything other than JPEG, PNG, or WebP, an unknown bucket returns 400, and dev origins come only from `ALLOWED_DEV_ORIGINS`) is not deployed yet. Do not deploy or redeploy the function or the Worker in this round.

When `exifServerStripRequired` is on, the client uploads once to the private `upload-staging` bucket at `{user id}/<random>.jpg` with `cacheControl: '0'`. The function reads that object, strips with the JPEG allowlist (and the PNG/WebP cleaners), writes the cleaned bytes to a new public path `{user id}/<new random>.<ext>` with no upsert, deletes the staging object, and returns that path. Only the returned path is stored on the photo row or `avatar_url` and shown. A failed strip, including 415, deletes the staging object and writes nothing public. The function does not overwrite a public path in place.

While the flag is off, the app still uploads straight to the public `photos` and `avatars` buckets, and the optional function call is ignored if it fails. Deploying the function by itself does not change that. Applying `220000` while the flag is still off removes those direct inserts, so the current app would be unable to upload. `230000` must be applied before that window, because a cleaned avatar path is `{id}/<uuid>.jpg` and the older check only allowed `{id}/avatar`. The flag-on build needs its own security hash gate. Do not reuse the hash of the build where the flag is off.

`20261205220000` keeps the buckets public, so a known URL can still be read. It keeps owner DELETE (`photos_storage_delete_own`, `avatars_delete_own`) and owner SELECT (`photos_select_own`, `avatars_select_own`). Account deletion does not delete storage objects, so keeping owner DELETE does not change that flow. It drops client INSERT and UPDATE on `photos` and `avatars`. `service_role`, which the function uses, still writes there.

Manual check after `apply_migration` of that file, then `list_migrations`:

- `storage.buckets` has `upload-staging` with `public = false`, `file_size_limit = 5242880`, and mime types jpeg, png, and webp.
- `pg_policies` on `storage.objects` includes `upload_staging_insert_own`, `upload_staging_select_own`, and `upload_staging_delete_own`.
- It does not include `photos_storage_insert_own`, `photos_storage_update_own`, `avatars_insert_own`, or `avatars_update_own`.
- It still includes `photos_storage_delete_own`, `avatars_delete_own`, `photos_select_own`, and `avatars_select_own`.
- As `authenticated`, an insert into `upload-staging` under another user's folder fails, and an insert into `photos` fails. As `service_role`, an insert into `photos` succeeds.

Deploy, only when Dolev asks, from a machine logged into the Supabase CLI for project `zzrmqcyciiucdwgyehfn`:

```
supabase functions deploy strip-photo-exif --project-ref zzrmqcyciiucdwgyehfn
```

Supabase injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Do not put those in the repo or the dashboard by hand. The function is on the free tier. It is not deployed in this round. Turn `exifServerStripRequired` on only after a call to the function returns 200. While that flag is true, a failed strip removes the object that was just uploaded and the upload fails in the open. It does not delete any older file.

Direct links to a hidden or deleted photo still work while the buckets are public. This round does not delete or move any stored file. Proposed follow-up, after QA, with no deletes in the migration itself:

- Make the `photos` bucket private.
- Serve feed images with short signed URLs created for the signed-in viewer, or for anon only when `hidden_at` is null, `deleted_at` is null, and the owner is not pending deletion.
- On hide, deletion, or a future purge, copy the object to a private `quarantine/` prefix and stop signing the old path. Leave the bytes in place until Dolev approves an actual delete.
- Do not apply that storage change in this batch.

## Worker

`wrangler.jsonc` sets `assets.binding` to `ASSETS`, `run_worker_first` to true, and `not_found_handling` to `single-page-application`. The worker runs on every request, including files. It calls `env.ASSETS.fetch`. A missing path still returns `index.html`, so the Expo routes keep working. An `http://` request is answered with `301` and a `Location` on `https://`.

`script-src` is `'self'` plus Turnstile. The locale and service-worker boot scripts are files (`/locale-boot.js`, `/sw-register.js`), so scripts do not use `'unsafe-inline'`. `style-src` keeps `'unsafe-inline'` because React Native Web injects `<style>` tags at runtime for layout. Those rules are created in the browser and are not known when the app is exported, so a hash or a nonce cannot list them. The static reset sheet is still `/expo-reset.css`. `img-src` and `connect-src` allow only `https://zzrmqcyciiucdwgyehfn.supabase.co` (and `wss://` for the same host), not `*.supabase.co`.

`public/_headers` carries the same header values for a Pages deploy. The worker is what production should run, because `_headers` cannot redirect `http` to `https`.

After `npx wrangler deploy` (from a machine that already ran `npm run export:web`, so `dist/` exists), check:

```bash
curl -sI http://wipe.dlvhawk.workers.dev/
```

Expect a `301` (or `308`) and `location: https://wipe.dlvhawk.workers.dev/`.

```bash
curl -sI https://wipe.dlvhawk.workers.dev/
```

Expect `200` and these headers (names are case-insensitive):

- `content-security-policy` contains `script-src 'self' https://challenges.cloudflare.com` and does not contain `unsafe-inline` on that script directive. It does contain `style-src 'self' 'unsafe-inline'` (see above). It contains `https://zzrmqcyciiucdwgyehfn.supabase.co` and does not contain `*.supabase.co`. It contains `frame-ancestors 'none'`.
- `strict-transport-security: max-age=31536000; includeSubDomains`
- `x-content-type-options: nosniff`
- `referrer-policy: strict-origin-when-cross-origin`
- `permissions-policy: camera=(self), microphone=(), geolocation=()`

```bash
curl -sI https://wipe.dlvhawk.workers.dev/settings
```

Expect `200`, `content-type` containing `text/html` (the SPA fallback), and the same security headers.

## Privacy page

`PRODUCT_CONFIG.privacyPageEnabled` is false, and `contactEmail` is empty. `/privacy` redirects home in either case, and Settings does not show the privacy link. The rendered page substitutes `{contact_email}` from `contactEmail`. An empty address cannot turn the page on. Leave the flag off until security approves the text and a real address is set. The deletion page in that text is `/delete-account`. NAS backups, the weekly board, owner notifications, and community rules are not described.

`/delete-account` is a public page. It works signed out, Settings links to it, and it explains in-app deletion plus the email fallback. `PRODUCT_CONFIG.accountDeletionEnabled` is still false, so the page does not run the deletion request. The 30-day note stays hidden. Turn `accountDeletionEnabled` on only after the v7.1 migrations are applied and QA has passed that flow. The availability check treats 401, 403, 404, 5xx, a network error, a timeout, and malformed JSON as not available.

Turn `privacyPageEnabled` on only after both of these are true:

1. Security has approved the current text.
2. The v7.1 migrations in the apply order above have been applied.

Turnstile lines are shown only when `EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set. Push lines are shown only when `pushNotificationsEnabled` is true. Push delivery is not built, so that flag is false and those lines are omitted in this build. In-app notifications stay in the text.

A photo hidden after reports, and a photo whose owner has asked to delete the account, is not returned to other users by the select policies or the weekly board. That is what the page means by hidden in the app. The public storage URL is a separate follow-up and is described above. Avatar uploads go through `preparePhotoJpeg`, so EXIF and GPS are removed before the file is stored.
