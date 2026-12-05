# iOS release (TestFlight)

This file is the checklist for a later TestFlight build. The repository already has the Expo config for it. Nobody has signed the app, created an Expo project, or talked to Apple from this change.

Do not commit an Apple ID, a Team ID, an App Store Connect app id, a `.p8` key, a certificate, a provisioning profile, or `EXPO_PUBLIC_SUPABASE_ANON_KEY`. `eas.json` uses the placeholders `FILL_IN_APPLE_ID_EMAIL`, `FILL_IN_ASC_APP_ID`, and `FILL_IN_APPLE_TEAM_ID` on purpose. There is no `extra.eas.projectId` in `app.json`. `eas init` is what writes that id, and it is Dolev's step.

## What is already set

| Item                       | Value                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| App name                   | `Wipe`                                                                                   |
| URL scheme                 | `wipe`                                                                                   |
| Bundle id                  | `app.wipe.mobile` (already in `app.json`; left as-is, not changed to `com.dlvhawk.wipe`) |
| Build number               | `ios.buildNumber` `1`                                                                    |
| Version                    | `0.1.0` (`expo.version`, the App Store version)                                          |
| iPhone only                | `ios.supportsTablet` is `false`                                                          |
| iOS icon                   | `assets/icon-ios-1024.png` (1024×1024, RGB, no alpha)                                    |
| Splash                     | Navy `#0B1424`, roll mark centered. No separate dark splash (see below).                 |
| Encryption export question | `ITSAppUsesNonExemptEncryption` = false                                                  |
| EAS version source         | `cli.appVersionSource` = `local`                                                         |
| Production build number    | `autoIncrement` on the `production` profile only                                         |

`development` builds an iOS Simulator app (`ios.simulator: true`, internal distribution). It is not a dev client: `expo-dev-client` is not installed. `preview` is an internal device build (ad hoc), not a simulator build. `production` is the store build used for TestFlight. Node on the EAS builder is `22.13.0`, which is the minimum this app's `package.json` allows. No `expo-updates` channel is set. Do not add Expo Updates or a paid Expo plan for this build.

The icon is the approved 1024 art from commit `33cc618` (`assets/icon-1024.png`), flattened onto its own background. That source was already opaque RGB, so the pixels match. The splash mark is `assets/adaptive-foreground-1024.png` from the same commit, cropped to the opaque pixels (the roll and its ground shadow) and centered on `#0B1424`. The web icon and the web splash path are unchanged.

A dark-mode splash image was not added. The app is locked to dark with `userInterfaceStyle: "dark"`. The `expo-splash-screen` plugin, when given a `dark` image, writes `UIUserInterfaceStyle` = `Automatic` and warns that the existing style stops the dark splash from working. That would undo the locked dark theme. The one splash is already the navy theme, so light and dark would be the same picture anyway.

## Placeholders to fill before submit

In `eas.json`, under `submit.production.ios`:

| Field         | What to put                                                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `appleId`     | The Apple ID email that is on the paid Apple Developer Program membership. Not a password.                                                                                 |
| `ascAppId`    | The numeric Apple ID of the app record in App Store Connect (App Information → Apple ID). It is a number such as a 10-digit id. It is not the bundle id `app.wipe.mobile`. |
| `appleTeamId` | The 10-character Team ID on [developer.apple.com/account](https://developer.apple.com/account) → Membership.                                                               |

Leave the three `FILL_IN_…` strings in git until those values exist. Do not invent them.

The public Supabase URL is already the default in the app (`https://zzrmqcyciiucdwgyehfn.supabase.co`). The anon key is not. For the EAS build, set `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the Expo project's environment variables (production), not in `eas.json` and not in git. Use the anon or publishable key. A `service_role` / `sb_secret_` key will be refused by the client and must not be used. `EXPO_PUBLIC_SUPABASE_URL` can be set to the same URL if you want it explicit. Do not set `EXPO_PUBLIC_TURNSTILE_SITE_KEY` on the iOS build until a native captcha exists (see the risk list).

## Steps that need Dolev

Times below are the work itself, not calendar padding. Apple's waits are called out separately.

### 1. Apple Developer Program — $99/year

Enroll at [developer.apple.com/programs](https://developer.apple.com/programs) with the Apple ID that will own Wipe. Individual enrollment is the usual choice for one person.

- Filling the form and paying: about 20–40 minutes.
- Apple's identity check: often within 48 hours, sometimes the same day. If they ask for a photo ID, add a few more days. A brand-new Apple ID with no purchase history is the slow case.
- A free Apple ID cannot create the distribution certificate TestFlight needs. Wait until the membership shows as active before the production build.

### 2. Free Expo account

Sign up at [expo.dev/signup](https://expo.dev/signup). The Free plan is enough for this build. It includes a limited monthly quota of low-priority builds and does not charge overage. When the quota is used up, new builds stop until the first day of the next calendar month. The current quota is on [expo.dev/pricing](https://expo.dev/pricing). Do not buy Starter ($19/month) or a larger plan for this.

Time: about 5 minutes.

### 3. Log in to EAS

From the repo, on a machine that has Node 22:

```bash
npx eas-cli@latest login
```

Time: about 2 minutes. This opens a browser or asks for the Expo username. Do not put the Expo password in the repo.

### 4. Link an EAS project

This repo has no `projectId` on purpose. The first time you build, EAS asks to create a project. You can also run:

```bash
npx eas-cli@latest init
```

That writes `extra.eas.projectId` into `app.json`. The id is not a secret. Commit it after it exists. Do not commit anything else `eas init` might touch if it adds credentials.

Time: about 5 minutes.

### 5. App Store Connect app record

After the Developer membership is active:

1. In Certificates, Identifiers & Profiles, register the bundle id `app.wipe.mobile` if EAS has not created it yet. EAS can also create it on the first production build.
2. In App Store Connect, create the app. Name: Wipe. Bundle id: `app.wipe.mobile`. SKU: any unique string you choose, for example `wipe-ios`. Primary language: Hebrew.
3. Copy the numeric Apple ID of that record into `eas.json` `ascAppId`, and the Team ID into `appleTeamId`.

Time: about 15–25 minutes once the membership is active.

### 6. Production build on the free tier

```bash
npx eas-cli@latest build -p ios --profile production
```

What this does:

- Uses the `production` profile: store distribution, not a simulator build.
- Reads `ios.buildNumber` from `app.json` (`appVersionSource` is `local`) and, because `autoIncrement` is true, bumps the last component before the build. After a successful start, commit the new `ios.buildNumber` or the next build will try to upload the same number and Apple will reject it.
- Asks Apple credentials the first time (Apple ID, or an App Store Connect API key). Let EAS create the distribution certificate and the App Store provisioning profile. Those files stay on Expo's servers. Do not download them into the repo.
- The first credential prompt is about 10–20 minutes if Apple's agreement prompts are already accepted. Accept the latest Paid Applications agreement in App Store Connect first, or the build stops there.
- Once a free-tier builder starts, an Expo iOS compile of this app is typically 15–40 minutes. The free queue is low priority and is often longer than the compile (commonly 15–90 minutes, and longer when the queue is busy).
- The build needs the anon key in the Expo environment, or the installed app opens with the missing-key message and cannot sign in.

Do not pass `--profile production` with a `large` resource class. The large builders are not on the Free plan. This `eas.json` does not set a resource class, so the default (medium) is used.

Simulator and internal builds, when you want them later:

```bash
npx eas-cli@latest build -p ios --profile development
npx eas-cli@latest build -p ios --profile preview
```

`development` does not need a distribution certificate. `preview` is an ad hoc install and needs the test devices registered on the Apple account.

### 7. Submit to TestFlight

Replace the three placeholders first, then:

```bash
npx eas-cli@latest submit -p ios --profile production
```

Upload is about 5–15 minutes. Apple processing after that is usually 10–30 minutes and sometimes up to a couple of hours. `ITSAppUsesNonExemptEncryption` is already false (standard HTTPS only, no custom encryption), so the export-compliance question should not block processing.

Internal TestFlight (people you add as users in App Store Connect) can install after processing. That does not require Beta App Review. External testers do. The first external review is often under a day and can take longer. App Store review is a separate, later submission. You do not need it for an internal TestFlight install.

### 8. Privacy policy URL

App Store Connect asks for a public privacy-policy URL. The in-app screen is `src/app/privacy.tsx`, and the text is `src/content/privacy-beta-he.md` and `src/content/privacy-beta-en.md`. `PRODUCT_CONFIG.privacyPageEnabled` is `false`, so `/privacy` redirects home. The English draft still contains the placeholder `{contact_email}`.

A reviewer must be able to open an `https://` URL without installing the app. Hosting the existing Hebrew and English text on the public site, with a real contact address instead of the placeholder, is about 30–90 minutes including a deploy. Pasting that URL into App Store Connect is a few minutes. Turning the in-app flag on without a public URL does not satisfy the form.

### 9. Account deletion URL `/delete-account`

The route exists: `src/app/delete-account.tsx`. `PRODUCT_CONFIG.accountDeletionEnabled` is `false`, so the screen redirects home and the settings row is hidden. The comment in `src/lib/product-config.ts` says it stays off until the account-deletion migration is applied and QA'd. There is no blocks table and no permanent purge (`accountPurgeEnabled` is false). The designed behavior is a 30-day hide, not an immediate erase.

Apple's account-deletion rule (guideline 5.1.1(v)) applies because the app creates accounts. The URL to give them is `https://<the public site>/delete-account`, and the same action has to work inside the app. Pasting the URL is about 5 minutes. Making the page actually delete an account is the server migration plus a QA pass, not a form field. Internal TestFlight can be installed before this works. Do not send the app to App Store review, or to external TestFlight, until a signed-in person can start deletion and the public URL does not redirect home.

### 10. User-generated content (guideline 1.2)

Wipe is a photo network. People upload photos and vote. Guideline 1.2 requires all of the following before App Store review, and before external TestFlight:

- A way to report content, and a person who acts on reports.
- A way to block an abusive user, and for that block to hide their content.
- Filtering of objectionable content.
- Published contact information so someone can reach you.

What the code does today:

- Report is implemented on a photo card. The `···` control on someone else's photo calls `fileReport` in `src/lib/admin.ts` (`src/components/feed/PhotoCard.tsx`). The product config hides a photo after 3 distinct reporters, with a daily quota, if those migrations are applied on the server.
- Block is not implemented. The settings row labeled blocked users is behind `PRODUCT_CONFIG.placeholderSettingsEnabled`, which is `false`. There is no block screen and no block table in `supabase/`.
- Terms, rules, and help are the same hidden placeholders.
- The privacy draft's contact address is still `{contact_email}`.

Internal TestFlight does not run a 1.2 review. External beta review and App Store review do. Building the block control and publishing a contact address is product work, not a setting in `eas.json`. Budget it as its own change, not as part of the hour you spend in App Store Connect.

## Privacy manifest

`ios.privacyManifests` is the app's `PrivacyInfo.xcprivacy`. Apple often does not merge the manifests inside static CocoaPods, so the reasons below are copied from the manifests of the native libraries this project actually links. `NSPrivacyTracking` is false. There is no tracking domain.

Collected data in the same file is only what the app sends to its own backend, linked to the account, not used for tracking, purpose App Functionality: email address, name (username), user ID, photos, other user content (captions), and product interaction (votes). Birth date is not stored (`storeBirthDate` is false). Location is stripped with the EXIF. App Store Connect nutrition labels have to match this list. Do not leave the collected-data array empty: Expo writes an empty array when the key is omitted, and an empty array means "we collect nothing."

| API              | Reasons                      | Why this app                                                                                                                                                                                            |
| ---------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UserDefaults     | `CA92.1`                     | AsyncStorage (auth session, locale, recovery flag), `expo-constants`, `expo-localization`, `expo-system-ui`, React Native. Same-app storage only.                                                       |
| File timestamp   | `C617.1`, `0A2A.1`, `3B52.1` | `C617.1` is AsyncStorage and React Native, for files inside the app container. `0A2A.1` and `3B52.1` are declared by `expo-file-system`, which Expo pulls in and which backs reading the prepared JPEG. |
| Disk space       | `E174.1`, `85F4.1`           | Declared by `expo-file-system`. The JS code checks the JPEG's byte length; it does not display free disk space to the user.                                                                             |
| System boot time | `35F9.1`                     | Declared by React Native's timing code and by `expo-device`. `expo-device` is a direct dependency, so it is linked even though the screens do not import it.                                            |

No required-reason category was added for APIs this binary does not ship. There is no `expo-updates`, so this app does not add a boot-time reason of its own beyond the libraries above.

Photo and camera strings are Hebrew and English in one Info.plist value, because the development region is Hebrew and there is no per-language `InfoPlist.strings` yet:

- `NSPhotoLibraryUsageDescription` — choose a photo to upload, and update the profile photo. Used by the upload screen and the avatar screen.
- `NSCameraUsageDescription` — take a photo to upload. The camera is only on the upload screen.
- `NSPhotoLibraryAddUsageDescription` — required because `requestMediaLibraryPermissionsAsync` asks for `PHAccessLevel.readWrite` (`expo-image-picker`). Without this key, that call crashes on iOS. The app does not save new photos into the library. The string says that.
- Microphone permission is set to `false` on the image-picker plugin. The app never records audio, so the default microphone prompt is not added.

## What can break on iOS

These are native-only gaps in the current code. The web PWA is the shipped client. None of this was run on a simulator here.

1. **Reading the prepared photo with `fetch`.** `src/lib/prepare-photo.ts` loads the JPEG with `fetch(uri)` after `expo-image-manipulator` saves it. On the web that URI is a `blob:` URL and it works. On iOS the picker and the manipulator return a `file://` URI. React Native's `fetch` often cannot read `file://` and fails with a network error, which would surface as the "could not prepare the photo" message on upload and on avatar save. This is the first thing to try on a simulator build: library photo, then camera photo.

2. **Photo permission is required before the picker opens.** Upload and avatar call `requestMediaLibraryPermissionsAsync` and stop if it is not granted (`src/app/(app)/(tabs)/upload.tsx`, `src/app/(app)/avatar.tsx`). On iOS 14 and later the system picker can select a photo without full library access. If the person taps Don't Allow, this app never opens the picker. Limited access (`accessPrivileges: "limited"`) still counts as granted.

3. **Camera photos may be HEIC.** The manipulator is asked to write JPEG and EXIF is stripped in JS afterwards. Confirm a camera capture survives that path. The avatar screen has no camera, only the library.

4. **Password reset does not open the app.** On the web, recovery is detected from `window.location` (`src/auth/AuthProvider.tsx`). On iOS that branch is skipped and only AsyncStorage is used. `getAuthRedirect` uses `Linking.createURL`, so a native reset email would need a `wipe://` redirect allowed in Supabase. The hosted redirect list documented in the README is web origins. A reset link opened on an iPhone will hit the website in Safari, not the installed app. Sign-up and login themselves use the Supabase client and can work once the anon key is present.

5. **Turnstile does not run natively.** `src/components/auth/Turnstile.tsx` renders nothing. `turnstileEnabled()` is true only on web when `EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set. The iOS client will not send a captcha token. If the Supabase project later requires a captcha token for every auth request, iOS sign-up, login, and password reset fail. Leave the site key unset for the iOS build until there is a native check.

6. **Service worker and the Cloudflare worker are web-only.** `public/sw.js`, `public/sw-register.js`, and `worker/index.js` (CSP, camera permission policy) are not in the iOS binary. There is no offline shell on iOS. That is expected. It is not a crash.

7. **Web storage and DOM calls are guarded.** Session storage uses `window.localStorage` only when `Platform.OS === 'web'`; iOS uses AsyncStorage (`src/lib/supabase.ts`). `document.querySelector` scroll-into-view and `document.documentElement` lang/dir are inside web checks. `navigator.vibrate` in `PhotoCard` is skipped when the function is missing, so a vote does not haptic on iOS. `prefers-reduced-motion` uses `window.matchMedia`, which is absent in React Native, so reduced motion stays off unless iOS exposes `matchMedia`.

8. **`src/global.css` is dropped on native.** Metro turns a CSS import into an empty module when the platform is not web. The `html` / `body` / `#root` background, the focus outline, and the image-drag rules do not apply. The navy background is also set in the root React Native view, so the screen should still be `#0B1424`. Focus rings will not match the web app.

9. **RTL may need a restart.** `LocaleProvider` sets `direction` on the root view, which applies immediately, and also calls `I18nManager.forceRTL`. On iOS, `forceRTL` does not take effect until the process restarts. The first Hebrew launch can be mixed until the app is killed and opened again.

10. **Add to Home Screen hint is web-only.** `IosInstallHint` returns nothing unless `Platform.OS === 'web'`. A native install does not need it.

11. **iPad.** `supportsTablet` is false. iPad runs the iPhone-sized app. There is no tablet layout.

12. **Linked native modules the screens do not import.** `expo-device`, `expo-glass-effect`, `expo-symbols`, and `expo-web-browser` are dependencies and will be linked. Glass effect's pod targets iOS 16.4, which matches this SDK. They should compile. They are extra native code, not a second UI.

13. **Store review, separate from a crash.** Privacy URL, account deletion, block, and a real contact address are the review blockers in sections 8–10. Age is 16 in product config; an App Store questionnaire for a photo network with user content is often rated higher than 16. That is a rating question, not a code crash.
