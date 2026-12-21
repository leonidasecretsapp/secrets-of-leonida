# Secrets of Leonida — mobile wrapper (TEST ONLY)

Capacitor 7 wrapper around the existing web prototype
(`secretos-de-leonida`, React 19 + TypeScript). **Not published to any
store. No money spent. No developer accounts created.**

- App ID: `com.leonidasecrets.app`
- App name: Secrets of Leonida, version 1.1 (build 5)
- Default language: English (ES toggle in-app, as in the web app)
- Map / coordinate credit preserved: the app footer and map overlay
  already say “Map data from Open GTA 6 Map (fbritoferreira), CC BY 4.0”.

## What is in this folder

| Path | What it is |
|---|---|
| `capacitor.config.ts` | App ID/name, `www` webDir, dark splash background `#12082e` |
| `www/` | Built web bundle for the wrapper (generated, see below) |
| `catalog-snapshot.json` | Static snapshot of the 76 secrets, taken from the web app's `server/src/catalog.ts` on 2026-12-21 |
| `src-offline/offline-actions.js` | Local replacement for the server `./actions` endpoint (see below) |
| `scripts/build-www.mjs` | Rebuilds `www/` from the web prototype (read-only copy) |
| `scripts/snapshot-catalog.mjs` | Refresh the catalog snapshot with Bun |
| `android/` | Capacitor Android project (SDK 36, min SDK 24, AGP 8.11.1, R8 minify + shrinkResources in release) |
| `ios/` | Capacitor iOS project (bundle ID `com.leonidasecrets.app`, iOS 14.0+) |
| `assets/icon.png`, `assets/splash.png` | Icon/splash sources, made from the neon profile image |
| `.github/workflows/android-debug-apk.yml` | Cloud build for the debug APK (manual trigger) |
| `.github/workflows/ios-testflight.yml` | Cloud build for iOS TestFlight (manual trigger) |
| `ios/fastlane/` | Fastlane `beta` lane (archive + upload to TestFlight) |
| `docs/ios-cloud-build.md` | iOS cloud-build evaluation + credentials checklist |

## How the wrap works (and what breaks offline)

The web app is **not** a static site. Its React client POSTs
`{ action, args }` to `./actions` and expects `{ data }` back; the
server (`server/src/actions.ts`) answers from a SQLite database
(`app.db`): `getState` (catalog + found/favorite progress + submissions
+ language), `setProgress`, `setLang`, `submitSecret`,
`deleteSubmission`, `seedSecrets`.

A plain bundle of `client/dist` would therefore load the UI and then
show “The catalog could not be loaded” — there is no `./actions`
inside a phone. Two options were considered:

1. **Load the live hosted app in the wrapper** (`server.url`) —
   rejected: the fullstack artifact has no public URL and needs Muse
   auth, so a phone could not reach it.
2. **Bundle the client + a local data layer** — chosen for testing:
   `scripts/build-www.mjs` copies `client/dist` into `www/`, adds
   `catalog.json` (the 31-secret snapshot) and `offline-actions.js`,
   injected before the React bundle. The shim intercepts `fetch` calls
   to `*/actions` and answers them from the snapshot + `localStorage`
   (progress, language, submissions). Everything else passes through.

Consequences for the test build (important for Javier's testing):

- Works fully offline. All 31 secrets, map, search, filters,
  favorites, “I found it”, language toggle and the submission form work.
- **Progress/favorites/language live only on that device**
  (localStorage). They do **not** sync with the web app, and a
  reinstall wipes them. Submissions sent while online **are** also
  stored in the Cloudflare backend (see "Backend" below) and emailed
  to the team; the local copy is kept as a record. Submissions made
  offline stay local-only until the user is back online — the shim
  retries the backend on the next submit, it does not queue old ones.
- The catalog is a **snapshot of 2026-12-09**. The web app's weekly
  updates do not flow in automatically. Refresh with:
  `bun scripts/snapshot-catalog.mjs && node scripts/build-www.mjs &&
  npx cap sync android` (and `npx cap sync ios` on a Mac).
- No ads, no in-app purchase yet. No analytics. No push.

## Backend (Dec 9, 2026)

- Live Cloudflare Worker: `https://secrets-of-leonida-api.leonidasecretsapp.workers.dev`
  (`GET /health` → `{"ok":true}`; `POST /submit-secret` verified live
  via curl from Javier's computer on 2026-12-09 — response
  `{"ok":true,"id":1,"email_sent":true}` and the email arrived in
  `leonidasecretsapp@gmail.com` at 19:12 EST). Code in
  `workspace/secrets-of-leonida/backend/` (Worker + D1 + Resend, $0).
- `submitSecret` in `src-offline/offline-actions.js` (copied to
  `www/offline-actions.js` by `scripts/build-www.mjs`) now tries the
  Worker first: on success the submission is stored server-side
  (pending verification, email sent) and locally with the Worker's id
  (`backendId`, `emailSent`, `sentToBackend: true`). On a Worker 400
  validation error nothing is stored and the Worker's message is
  shown. On network failure, timeout (8 s), 429 rate-limit or any
  other non-400 error it falls back to the old local-only behaviour
  (`sentToBackend: false`) and still returns a local id, so the form
  works offline. Local validation (title ≥ 3, description ≥ 10 chars)
  still runs first.
- Progress, favorites and language are **still local-only** — only
  submissions go to the backend.
- Shim logic is covered by `test-backend-shim.mjs` (19 checks:
  Worker success / 400 / network failure / 429 / local validation) —
  run with `node test-backend-shim.mjs`. It uses mocked fetch and
  never calls the real Worker.
- **Next step:** Javier tests a new APK built via GitHub Actions
  after approving these local changes (local first, then sync
  `mobile/` to the GitHub repo `leonidasecretsapp/secrets-of-leonida`
  — do NOT push from this VM). Then test one submission from the S26
  and check that the email arrives in `leonidasecretsapp@gmail.com`.

## v1 (Dec 9, 2026) — Trucos tab + contact footer

- Web v1 approved by Javier Dec 9 evening and synced into this mobile
  build via `node scripts/build-www.mjs` (31 secrets, rebuild ran clean).
- New **Trucos / Tricks** tab: 9 verified tricks (incl. the silencer
  trick) + a post-story cheats section (4 confirmed codes, with the
  trophy/saving warning), bilingual EN/ES with category filters.
  Verified in rebuilt `www/`: "Trucos"/"Tricks", cheat codes and trick
  content (Moses, WAiNK, silenciador/suppressor) present in the bundle.
- Contact footer at the bottom of both Secrets and Tricks tabs:
  `mailto:leonidasecretsapp@gmail.com` (EN/ES), verified in rebuilt `www/`.
- Secrets catalog unchanged: still 31. `catalog-snapshot.json` needed no
  refresh (same 31 slugs).
- Backend wiring unchanged: `www/offline-actions.js` is byte-identical
  to `src-offline/offline-actions.js`, still contains `BACKEND_URL` and
  the backend-first `submitSecret` (Worker first, local fallback).
  Shim tests: `node test-backend-shim.mjs` → 19 passed, 0 failed.
- `npx cap sync android` succeeded; synced Android assets verified to
  contain Trucos, the mailto footer, `BACKEND_URL` and the 31-secret
  catalog. No Gradle/APK build attempted (known VM failure).
- Next step: sync `mobile/` to the GitHub repo
  `leonidasecretsapp/secrets-of-leonida`, run the "Android debug APK"
  workflow, install on the S26 and check the Trucos tab + footer.

## Lighthouse Ghosts enrichment synced to mobile (Dec 10, 2026)

- Web enrichment Dec 10 morning (full 4-step Lighthouse Ghosts, EN/ES)
  synced into this mobile build: `bun scripts/snapshot-catalog.mjs`
  (31 secrets), `node scripts/build-www.mjs`, shim tests 19/19,
  `npx cap sync android`. Verified in rebuilt `www/catalog.json` and in
  Android assets: St Lucia Lighthouse on Little Hardin Island, ghosts
  after midnight, logbook, ~1:30 AM dive for the Cursed Knife, ghost ship
  before sunrise.
- Synced into `../repo/mobile/` (catalog, `www/`, Android assets) and
  packed as `../repo-for-github-v11.zip`. Next step: Javier pushes via
  GitHub Desktop, runs the "Android debug APK" workflow, installs on the
  S26 and checks the Lighthouse Ghosts card.

## Catalog 31 → 36 synced to mobile (Dec 11, 2026)

- Web catalog grew 31 → 36 on Dec 10–11 and was synced into this mobile
  build: `bun scripts/snapshot-catalog.mjs` (36 secrets),
  `node scripts/build-www.mjs`, shim tests 19/19, `npx cap sync android`.
  Verified 36 in `www/catalog.json` and in Android assets, including the
  five new cards — By Invitation Only, Platypus IV, the Belpoint yacht,
  the 10 free hidden cars and the Leviathan skeleton — plus the Hotel
  Marbelle reward now naming Lucia's Crowex Ambassador "Breakfast" watch.
- Synced into `../repo/mobile/` and packed as
  `../repo-for-github-v12.zip`. versionCode is still 2: fine for a debug
  APK on the S26; bump to 3 before uploading a new AAB to Play, since
  versionCode 2 is already used in Internal testing.

## Release AAB for Google Play (Dec 9, 2026)

- Play developer account created as personal Dec 9 night; v1 is clean
  (no ads, no in-app purchase — ads + $2-3 no-ads purchase deferred to v1.1).
- `android/app/build.gradle` now has a release `signingConfig` that
  reads its values from env vars only in CI:
  `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. No passwords are
  committed. Locally, without those vars, a release build stays unsigned.
- New workflow `.github/workflows/android-release-aab.yml` (manual
  trigger): `npm ci`, `npx cap sync android`, decode the keystore from
  the `ANDROID_KEYSTORE_BASE64` GitHub secret, `bash ./gradlew
  bundleRelease`, upload `app-release.aab` (versionCode 1, versionName
  1.0, applicationId `com.leonidasecrets.app`).
- The upload keystore must be generated by Javier on his computer
  (keytool) and backed up safely with its passwords — losing it makes
  future updates painful. Only its base64 goes into GitHub Secrets;
  never send the keystore or passwords in chat, and never commit them.

## Rebuild (after a web-app change)

```sh
cd ~/workspace/secrets-of-leonida/mobile
node scripts/build-www.mjs
npx cap sync android   # and: npx cap sync ios
```

The artifact source under `~/workspace/ts-spaces/secretos-de-leonida`
is never edited by this project; `build-www.mjs` only reads
`client/dist` and `server/src/catalog.ts`.

## Why there is no APK yet (honest status, 2026-12-09)

**No `app-debug.apk` was produced in this VM.** Everything up to the
Gradle build was completed and verified:

- Capacitor 7.6.11, Android + iOS platforms added, icon/splash
  generated from the neon profile image (87 Android assets, 10 iOS).
- Android SDK installed at `~/Android/sdk`: cmdline-tools 19.0,
  platform-tools 37.0.4, platform android-35, build-tools 35.0.0,
  licences accepted, JDK 21, Gradle 8.11.1 installed at
  `~/Android/gradle-8.11.1`.
- `www/` verified: shim loads before the bundle, catalog has 31
  secrets across all 6 zones, shim implements all 6 actions.

The Gradle build itself fails in this VM, every time, at the same
point (6 attempts, incl. `--no-daemon`, `--debug`, background run):

> `Could not receive a message from the daemon.`
> Debug log: the client connects to the daemon on 127.0.0.1, dispatches
> the build, and ~80 ms later the connection drops; the daemon log
> shows it started and was listening, with no exception and no OOM
> trace. Loopback TCP itself works in this VM (verified with a plain
> Python socket).

Contributing VM limits found along the way (all fixed except the
daemon issue): `/tmp` is a 512 MB tmpfs that filled up and truncated
downloads (SDK downloads now go to `~/Android/dl`); `sdkmanager` and
the Gradle wrapper cannot tunnel through this VM's egress proxy with
Java's `HttpURLConnection` (worked around by downloading SDK/Gradle
zips with curl); the VM has ~500 MB free RAM of 8 GB while Gradle
wants a 1–1.5 GB daemon heap.

**Concrete next step (no new work needed in this folder):** run the
included workflow `.github/workflows/android-debug-apk.yml` — push
this `mobile/` folder to a GitHub repo, Actions → “Android debug APK”
→ Run workflow. It does `npm ci`, rebuilds `www/`, `npx cap sync
android`, `./gradlew assembleDebug`, and uploads `app-debug.apk` as
an artifact. On a public repo the Linux runner minutes are free; on a
private repo they draw from the plan's included minutes. Then install
the APK on the Samsung S26 / S20 FE (allow “install unknown apps”
for the browser/files app once) and test. The same repo can later
run the iOS workflow.

## iPad / iOS status

No iPad build exists and none can be produced on Linux — Xcode only
runs on macOS. See `docs/ios-cloud-build.md` for the full evaluation.

Short version: the cheapest viable path is **GitHub Actions**
(workflow template included), **$0 extra on a public repo**
(standard macOS runners free; private repo $0.062/min after the
Free plan's $12/mo credit, ~190 macOS min/mo), plus the unavoidable
**Apple Developer Program $99/year**. Alternatives checked
9 Dec 2026: Codemagic 500 free Mac mini min/mo (figure from the
brief — my price lookup failed that day, verify on their site);
Capgo Build, no free plan, 14-day trial then from $12/mo;
Xcode Cloud, 25 compute hours/mo included with the Apple membership.
Javier will need to provide: Apple Developer enrolment, an
App Store Connect API key (Key ID + Issuer ID + `.p8`, downloadable
once), and his Apple ID email for the TestFlight internal-tester
invite. No iPad UDID is needed for TestFlight. Nothing has been
signed up for and no credentials exist yet.

## Catalog 48 → 76 synced to mobile (Dec 21, 2026)

- Web catalog grew 48 → 76 and was synced into this mobile build:
  `bun scripts/snapshot-catalog.mjs` (76 secrets),
  `node scripts/build-www.mjs`, shim tests 19/19, `npx cap sync android`.
- Includes the Dec 14–16 web fixes: scroll-lock with the secret sheet
  open, go-to-top/bottom buttons, the sticky ♥ Favorites / 👁 Still
  missing bar, and the 4 high-priority submission-form fixes
  (emailQueued, offline queue with retry, local IDs + backendId,
  real error messages).
- versionCode 4 → 5, versionName 1.0 → 1.1.
- Same 1.1 re-synced later on Dec 21 (before any Play upload, so
  versionCode stays 5) adding the welcome / what's-new window with
  the Instagram link and secrets 73–76 (76 total).
