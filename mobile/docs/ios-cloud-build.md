# iOS / iPad cloud build — Secrets of Leonida (test only)

Status: **not built yet, nothing signed up, $0 spent.** This is the evaluated
plan. The iOS project in this folder (`ios/`, bundle ID
`com.leonidasecrets.app`, version 1.0 build 1, iOS 14.0+) is ready to be
built by a cloud Mac — iOS cannot be compiled on this Linux VM, and Xcode
only runs on macOS.

## The one thing no cloud option removes: Apple Developer Program

- **Apple Developer Program: $99 USD/year**, paid to Apple by Javier.
  Enrol at developer.apple.com with the app's Apple ID (suggested:
  `leonidasecretsapp@gmail.com` — the same account as the app's Gmail /
  Instagram, so the app identity stays separate from Javier's personal
  Apple ID). Apple verifies identity; enrolment can take a day or two.
- Without it there is **no TestFlight and no App Store**. A cloud Mac can
  compile an unsigned `.app`, but it cannot be installed on a real iPad
  without a paid developer account and signing.
- For testing on his own iPad, Javier is added as an **internal tester**
  in App Store Connect (up to 100 internal testers, no App Store review
  needed for internal TestFlight builds). He installs Apple's free
  **TestFlight** app on the iPad and accepts the invite. No iPad UDID
  is needed for TestFlight (unlike ad-hoc distribution).

## Recommended path: GitHub Actions (cheapest)

| | GitHub Actions | Codemagic | Capgo Build | Xcode Cloud |
|---|---|---|---|---|
| Mac build cost | **$0 on a public repo** (standard macOS runners free, per GitHub billing docs, Dec 2026). Private repo: $0.062/min after the Free plan's $12/mo credit (~190 macOS min/mo) | 500 free Mac mini minutes/month on the free tier (figure given in the brief — **not re-verified**: my price lookup for Codemagic failed on 2026-12-09, check codemagic.io/pricing before budgeting) | No free plan; 14-day trial, then from $12/mo billed yearly ($14/mo monthly), 1 build hour/mo on Solo | 25 compute hours/mo included with the $99 Apple Developer membership |
| Setup effort | A workflow file (template included: `.github/workflows/ios-testflight.yml`) + Fastlane | Guided UI, Capacitor-friendly | Guided UI, Capacitor-specific, includes live updates | Built into App Store Connect, Xcode-project only |
| Signing | App Store Connect API key + distribution cert/profile (see below) | Same Apple credentials, managed in Codemagic UI | Same Apple credentials, managed in Capgo UI | Apple-managed, easiest signing |
| Verdict | **Recommended**: $0 extra, full control, no new vendor | Good fallback if GitHub feels too technical | Only worth it later, for live updates | Good second choice if GitHub fails; limited to 25 h/mo |

A typical Capacitor iOS build takes ~5–15 min on a cloud Mac, so even the
metered options cover many test builds a month.

## Exact credentials Javier will need to provide (when he says go)

Nothing below exists yet — do **not** paste any of these into chat. They
go into the build service as secrets, never into the repo.

1. **Apple Developer Program membership** ($99/yr) — enrolled, and the
   app registered in App Store Connect with bundle ID
   `com.leonidasecrets.app`.
2. **App Store Connect API key** — created in App Store Connect →
   Users and Access → Integrations → Team Keys, role **Admin** (or
   App Manager). Three values, and the `.p8` key file can be downloaded
   **only once**:
   - `ASC_KEY_ID` — the key's ID
   - `ASC_ISSUER_ID` — the issuer ID
   - `ASC_KEY_CONTENT` — the `.p8` file contents (base64 in the secret)
3. **iOS distribution certificate + provisioning profile** — Fastlane's
   `cert`/`sigh` can create these automatically with the API key above
   (the template workflow does this), or they can be created manually in
   the Developer portal and stored as base64 GitHub secrets
   (`IOS_CERT_P12`, `IOS_CERT_PASSWORD`, `IOS_PROVISIONING_PROFILE`).
   The workflow template uses the automatic route, so in practice only
   item 2 is needed.
4. **GitHub repo** containing this `mobile/` folder (public = free
   minutes; private = metered, see table). No code is published anywhere
   yet, and the repo must not contain any secrets — only the workflow
   file and the Fastlane config.
5. **His Apple ID email** (for the TestFlight internal-tester invite) and
   the TestFlight app installed on the iPad.

## How a test build would flow (GitHub Actions)

1. Javier enrols in the Apple Developer Program and creates the API key.
2. The `mobile/` folder is pushed to a GitHub repo; the API-key values
   are added as repository secrets (`ASC_KEY_ID`, `ASC_ISSUER_ID`,
   `ASC_KEY_CONTENT`).
3. In GitHub → Actions → "iOS TestFlight build" → Run workflow.
4. The runner (macOS, Xcode) runs `npm ci`, rebuilds `www/` from the
   web prototype, `npx cap sync ios`, archives with `xcodebuild`, and
   uploads to TestFlight with Fastlane (`pilot`).
5. Javier gets a TestFlight email/invite on the iPad, installs the build,
   and tests the same 31 secrets, map, favorites and found-progress as
   on Android (progress is stored on-device only in this test build —
   it does not sync with the web app).

## What is already in this folder for that

- `ios/` — the Capacitor iOS project (workspace `ios/App/App.xcworkspace`,
  scheme `App`, bundle ID `com.leonidasecrets.app`).
- `.github/workflows/ios-testflight.yml` — workflow template (manual
  trigger only, no automatic runs).
- `ios/fastlane/Fastfile` + `ios/fastlane/Gemfile` — `fastlane beta`
  lane: API-key auth, archive, upload to TestFlight.
- `assets/icon.png` / `assets/splash.png` — already generated into the
  iOS icon/splash sets by `@capacitor/assets`.

## Honest limits

- A cloud build still needs the $99 Apple membership and the API key;
  there is no free way to install on a real iPad without them.
- TestFlight builds expire after 90 days; a new build is needed to
  keep testing.
- The first build often fails on signing (certificate/profile mismatch)
  — that is normal and fixable in the workflow logs, not a sign the
  approach is wrong.
- The iPad build will be the same offline test build as Android:
  catalog snapshot of 2026-12-09, on-device progress only, no ads,
  no in-app purchase yet.
