# Wipe

Hebrew (RTL) photo social network. This repository currently contains phases 0 and 1: the Expo app shell, the installable web PWA, and email/password auth against Supabase.

Slogan: Would you wipe? / Do you like? If not – wipe.

The same project is meant to ship later to iOS with Expo EAS and TestFlight. Navigation, storage, and image picking use Expo APIs that work on web and native.

## Stack

- Expo SDK 58, Expo Router, TypeScript, React Native Web
- Supabase Auth, Postgres, and Storage (`@supabase/supabase-js`)
- Static web export for Cloudflare Pages (`web.output` is `single`, an SPA)

No paid services. The linked Supabase project is on the Free plan in `eu-central-1`.

## Local run

Requires Node `^22.13.0` (or 24+). See `.node-version`.

```bash
npm install
cp .env.example .env
# Paste the anon key into .env. Do not commit .env.
npm run web
```

Other checks:

```bash
npm test
npm run typecheck
npm run lint
npm run export:web
```

`npm run web` opens the dev server (usually http://localhost:8081). The production bundle is `npm run export:web`, which writes `dist/`.

The app runs without a key. Sign-up and login then show a Hebrew message that the public anon key is missing, and the welcome screen offers a preview of the shell. A placeholder key such as `your-anon-key` is treated as missing. A `service_role` key is refused and is never used by the client.

## Environment

`.env` and `.env.local` are gitignored. Only `.env.example` is committed.

| Variable                        | Value                                           |
| ------------------------------- | ----------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | `https://zzrmqcyciiucdwgyehfn.supabase.co`      |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | the public anon key, or the new publishable key |

Metro inlines `EXPO_PUBLIC_*` at **build** time. Cloudflare Pages must have both variables set before the build, not only at runtime.

Never put the `service_role` / secret key in the app, in a committed env file, or in a client bundle. The client rejects a key whose JWT role is `service_role`.

## Supabase

Project ref: `zzrmqcyciiucdwgyehfn`  
URL: https://zzrmqcyciiucdwgyehfn.supabase.co  
Region: `eu-central-1`  
Plan: Free  
Config: `supabase/config.toml` (`project_id` is that ref). Email confirmation is off in the local config. The hosted project is configured in the dashboard, not by this file.

### Where to copy the key

1. Open the project: https://supabase.com/dashboard/project/zzrmqcyciiucdwgyehfn
2. Go to **Project Settings → API Keys**: https://supabase.com/dashboard/project/zzrmqcyciiucdwgyehfn/settings/api-keys
3. Copy the **anon** public key. If the dashboard only shows the newer keys, copy the **publishable** key. Either one goes in `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. The project URL is already filled in `.env.example`. It is also the default in the app if that variable is empty.
5. Do **not** copy the secret key (`service_role` or `sb_secret_...`). The app refuses both.

### Turn off email confirmation

There is no custom SMTP domain yet, so sign-up must create a session immediately.

1. Open **Authentication → Sign In / Providers → Email**: https://supabase.com/dashboard/project/zzrmqcyciiucdwgyehfn/auth/providers
2. Turn **Confirm email** off.
3. Save.

If confirmation stays on, sign-up does not open the app. The screen asks the person to check their email. It does not mention the dashboard.

### Password reset and SMTP

The forgot-password screen calls `resetPasswordForEmail` and only tells the person that a link is sent if the account exists. Mail is delivered only after SMTP is configured in the Supabase dashboard (Authentication → Emails). That setup note stays here, not in the app.

Under **Authentication → URL Configuration** (https://supabase.com/dashboard/project/zzrmqcyciiucdwgyehfn/auth/url-configuration), set:

- Site URL: the deployed origin, for example `https://<project>.pages.dev`
- Redirect URLs:
  - `http://localhost:8081/**` for local Expo web
  - `https://<project>.pages.dev/**` once Cloudflare Pages has a URL
  - the same origins with `/reset-password` if the wildcard is not used

The reset link must land on `/reset-password`. Until a new password is saved, that recovery session cannot open the rest of the app. Cancel signs out.

### Apply the migrations

SQL lives in `supabase/migrations` and is **not** applied by this repository. Apply it after review, in order:

1. `supabase/migrations/20261203120000_profiles.sql`
2. `supabase/migrations/20261203120100_avatars_bucket.sql`
3. `supabase/migrations/20261204120000_function_search_path.sql`
4. `supabase/migrations/20261204130000_photos.sql`
5. `supabase/migrations/20261204130100_photos_bucket.sql`
6. `supabase/migrations/20261204140000_votes.sql`
7. `supabase/migrations/20261204150000_qa_fixes.sql`
8. `supabase/migrations/20261204160000_username_dots.sql`
9. `supabase/migrations/20261204170000_username_case.sql`
10. `supabase/migrations/20261204170100_admins.sql`
11. `supabase/migrations/20261204170200_reports.sql`
12. `supabase/migrations/20261204170300_hide_vote_counts.sql`
13. `supabase/migrations/20261204170400_admin_badge_and_reports.sql`

Either paste each file into the SQL editor (https://supabase.com/dashboard/project/zzrmqcyciiucdwgyehfn/sql/new) or, with the Supabase CLI logged in:

```bash
npx supabase link --project-ref zzrmqcyciiucdwgyehfn
npx supabase db push
```

What the SQL creates:

- `public.profiles`, one row per `auth.users` id
- username stored as typed (trimmed), unique on `lower(username)`, 3–20 characters, Hebrew letters, Latin letters, digits, underscore, and a single dot. `Wipe` and `wipe` are the same name. Existing mixed-case rows are not renamed
- a trigger that inserts the profile from `raw_user_meta_data.username` on sign-up
- `username_available(candidate)` for the sign-up check
- RLS: anyone can read profiles; a user can insert and update only their own row
- public Storage bucket `avatars`, one object at `{user_id}/avatar`, writes limited to that folder

Later migrations add photos and votes. Apply them in filename order after the profile migration. They are not applied from this repository.

- `20261204120000_function_search_path.sql` locks `search_path` on the profile helpers
- `20261204130000_photos.sql` creates `photos` (`new` for 24 hours, counters, `expires_at`, `grace_until`, `stage_reached_at`)
- `20261204130100_photos_bucket.sql` creates the public `photos` bucket. Known object URLs can be read. There is no list policy
- `20261204140000_votes.sql` creates one changeable vote per person per photo, blocks votes on your own photo, and maintains the counters

A later job can promote stages (100 likes to silver, 300 to gold, 1000 to star) and open a 2 hour grace when wipe downs pass likes and there are at least 20. That job is not in these files.

`20261204170000_username_case.sql` keeps the typed username and the case-insensitive unique index. It does not rename existing rows. `20261204170100_admins.sql` adds `public.admins` with no policies and `public.is_admin()`. Insert an admin row from the dashboard. The migration does not seed one. `20261204170200_reports.sql` adds `public.reports`. A signed-in user can insert a report only as themselves. Only an admin can read or update reports. `is_admin(uid)` stays read-only, and the file drops any policy on `public.admins`, so a user cannot grant themselves the role. The app calls that function. There is no admin column on `profiles`. `20261204170300_hide_vote_counts.sql` keeps `likes_count` on `public.photos` so it stays public, including in `select *`. Wipe-down totals and `grace_until` move to `public.photo_private`, which only the photo owner can select. No ratio, net score, progress, or danger flag is granted to other people. Votes stay visible only to the person who cast them, and that person can delete their own vote. A report insert must not ask the row back, because only an admin can select `public.reports`. `supabase/tests/photo_counts_rls.sql` checks that anon and another user can read likes and cannot read wipe-downs, and that the owner can. `20261204170400_admin_badge_and_reports.sql` replaces `is_admin(uuid)` with `is_admin()` for the caller only. The public badge is `profiles.is_admin`, kept in sync from `public.admins` and locked against signed-in updates. Reports are unique per person per photo.

### v7.7 migrations (not applied)

v7.7 adds five forward migrations, each with a rollback in `supabase/rollback/` (newest first in `supabase/tests/rollback-chain.mjs`). None is applied by this repository:

- `20261217110000_purge_claim_user_gone.sql`: the account file purge only claims accounts that are gone from `auth.users`
- `20261217120000_cron_schedule_explicit.sql`: applying migrations schedules no cron job; scheduling is the explicit `private.schedule_edge_function_jobs()`
- `20261217130000_avatar_face.sql`: `profiles.avatar_face` (1 to 8, default 1) for the roll-face avatar (flag `avatarFacesEnabled`, off)
- `20261217140000_terms_consent.sql`: `profiles.terms_version` / `terms_accepted_at`, written only by the sign-up trigger and `public.accept_terms()` (flag `termsConsentEnabled`, off)
- `20261217150000_profile_reports.sql`: a report can name a person (`reports.reported_user_id`) instead of a photo, so a person with no visible photo can be reported; one profile report per reporter and person

The client works before and after each one. v7.7 also bumps the service worker cache to `wipe-shell-v67a` and shows the release (`src/lib/release.ts`) in Settings.

### v7.8a migrations (not applied)

v7.8a adds four forward migrations, each with a rollback in `supabase/rollback/` (newest first in `supabase/tests/rollback-chain.mjs`), and edits five still-unapplied ones in place. None is applied by this repository:

- `20261218110000_db_jobs_schedule_explicit.sql`: applying `adjustable_thresholds`, `stage_job`, `stage_expiry` and `weekly_stars` no longer installs pg_cron or creates jobs (their cron blocks were removed in place); scheduling is the explicit `private.schedule_db_jobs()` (and `private.unschedule_db_jobs()`)
- `20261218120000_own_photo_delete.sql`: `public.delete_own_photo()` removes one of my own photos (soft delete, `photos.owner_deleted_at`); it gives back no upload and holds the live slot until the photo's own clock ends (flag `ownPhotoDeleteEnabled`, off)
- `20261218130000_profile_bio.sql`: `profiles.bio` (150 characters, 3 lines, cleaned by a trigger) and `public.set_bio()` (flag `bioEnabled`, off)
- `20261218140000_queue_open_too_long_alert.sql`: the ops alert `account_file_purge_queue_old` for a purge queue row open more than 7 days
- In place: `20261217140000_terms_consent.sql` accepts only versions on the allow-list `private.terms_versions` (L-36). `20261217150000_profile_reports.down.sql` refuses while profile-only reports exist unless `set local wipe.rollback_force = 'on'` (L-37).

The client works before and after each one. v7.8a also adds someone else's profile at `/u/[username]` inside the tabs, bumps the service worker cache to `wipe-shell-v68a` and the release to 7.8a.

## Cloudflare Pages

Do not deploy from this change. When you connect the repo:

| Setting          | Value                                                       |
| ---------------- | ----------------------------------------------------------- |
| Root directory   | `/`                                                         |
| Build command    | `npm ci && npm run verify:export`                           |
| Output directory | `dist`                                                      |
| Node             | `22`                                                        |
| Env              | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` |

`web.output` is `single`, so the export is one `index.html` plus assets. `public/_redirects` is copied into `dist` and tells Cloudflare Pages to fall back to `index.html` for client routes (`/*  /index.html  200`). Existing files, including `/sw.js` and the icons, are served as themselves.

The PWA manifest, standalone display, Hebrew RTL document, Apple touch icon, and iOS web-app meta tags are in `public/`. A small service worker caches same-origin GET responses and does not cache Supabase.

## iPhone home screen

Push later requires the site to be installed. The welcome screen explains that only in iOS Safari, and only before the app is installed: in Safari, tap Share, then **Add to Home Screen**.

## Logo

`assets/logo/roll.svg` is a placeholder of Dolev's sketch: a standing roll seen slightly from above, hole visible, one eye open, one winking, a smile. The word Wipe is drawn above it on the welcome screen, not inside the app icon. Regenerate the PNGs with `npm run icons` after replacing the SVG.

## What is still a placeholder

Phase 1 is the bilingual shell: Hebrew or English from the phone, a settings language switch, five tabs, the gold upload button, and the smart home (stars strip, the owner's on-the-way card, and Public / Following / Today's challenge). Discover, the weekly magazine, notifications, follow, and the recycle bin are still placeholders. The stage numbers live in `src/lib/stage-config.ts`. The logo is still a stand-in for Dolev's sketch.

## Scripts

| Script                  | What it does                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `npm run web`           | Expo dev server for web                                                                |
| `npm test`              | Jest tests for validation, username comparison, config checks, and Hebrew auth errors  |
| `npm run typecheck`     | `tsc --noEmit`                                                                         |
| `npm run lint`          | `expo lint`                                                                            |
| `npm run format`        | Prettier                                                                               |
| `npm run export:web`    | Static SPA in `dist/`                                                                  |
| `npm run verify:export` | Export the web app, then fail unless all 6 overlay faces are real WebP files in `dist` |
| `npm run icons`         | Rasterize the logo SVG                                                                 |
