# Secrets of Leonida — mobile wrapper (TEST ONLY)

Capacitor 7 wrapper around the existing web prototype
(`secretos-de-leonida`, React 19 + TypeScript). **Not published to any
store. No money spent. No developer accounts created.**

- App ID: `com.leonidasecrets.app`
- App name: Secrets of Leonida, version 1.0 (build 1)
- Default language: English (ES toggle in-app, as in the web app)
- Map / coordinate credit preserved: the app footer and map overlay
  already say “Map data from Open GTA 6 Map (fbritoferreira), CC BY 4.0”.

## What is in this folder

| Path | What it is |
|---|---|
| `capacitor.config.ts` | App ID/name, `www` webDir, dark splash background `#12082e` |
| `www/` | Built web bundle for the wrapper (generated, see below) |
| `catalog-snapshot.json` | Static snapshot of the 31 secrets, taken from the web app's `server/src/catalog.ts` on 2026-12-09 |
| `src-offline/offline-actions.js` | Local replacement for the server `./actions` endpoint (see below) |
| `scripts/build-www.mjs` | Rebuilds `www/` from the web prototype (read-only copy) |
| `scripts/snapshot-catalog.mjs` | Refresh the catalog snapshot with Bun |
| `android/` | Capacitor Android project (SDK 35, min SDK 23, AGP 8.7.2) |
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
- **Progress/favorites/submissions live only on that device**
  (localStorage). They do **not** sync with the web app, and a
  reinstall wipes them. Submissions stay “pending” on the device —
  they are not sent anywhere.
- The catalog is a **snapshot of 2026-12-09**. The web app's weekly
  updates do not flow in automatically. Refresh with:
  `bun scripts/snapshot-catalog.mjs && node scripts/build-www.mjs &&
  npx cap sync android` (and `npx cap sync ios` on a Mac).
- No ads, no in-app purchase yet. No analytics. No push.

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
