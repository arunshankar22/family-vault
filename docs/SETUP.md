# FamilyVault developer setup guide

Last updated 2026-12-18. Editable copy: https://claude.ai/artifact/QEtwmWJ73kgVVMkPuvNxEm. Never add secret values to this file.

## Overview

Everything below is how FamilyVault's accounts, servers and build pipeline were set up by hand, and how to redo each step. No secret values are written here: where a step makes a secret, it says where the secret lives (GitHub, Fly, EAS), never what it is. IDs that are not secret are included so nothing has to be looked up again.

| Item | Value |
| --- | --- |
| Repository | [arunshankar22/family-vault](https://github.com/arunshankar22/family-vault) |
| Working branch | `prototype-v1` ([PR 1](https://github.com/arunshankar22/family-vault/pull/1)); tester prep on `claude/project-thread-zea11i` ([PR 2](https://github.com/arunshankar22/family-vault/pull/2)) |
| Layout | `apps/api` (NestJS), `apps/mobile` (Expo SDK 58), `packages/crypto`, `packages/contract` (OpenAPI) |
| App IDs | iOS bundle and Android package both `com.familyvault.prototype`; URL scheme `familyvault` |
| Expo | account `arunshankarb`, project `familyvault`, id `7183b8e6-0640-4ada-9a6d-bb08f2cfc5da` |
| Test server | Fly app `familyvault-test`, region `sin` (Singapore), https://familyvault-test.fly.dev |
| File storage (test) | AWS S3 bucket `family-safe-vault-dev` |
| Firebase | project `familyvault-d77e1` |
| App Store Connect | app "FamilyVault Prototype", Apple ID `6847054623`; Apple team type Company/Organization |

### GitHub Actions secrets and variables

All set in GitHub > repository Settings > Secrets and variables > Actions.

| Name | Kind | Used by | What it is |
| --- | --- | --- | --- |
| `EXPO_TOKEN` | Secret | expo-update, app-build, testflight, play-internal | Expo access token for `arunshankarb` |
| `FLY_API_TOKEN` | Secret | deploy-test-server | Fly deploy token (`fly tokens create deploy`) |
| `ASC_API_KEY_P8` | Secret | app-build (iOS), testflight | Whole contents of the App Store Connect team key `.p8` |
| `ASC_KEY_ID` | Secret | same | That key's Key ID |
| `ASC_ISSUER_ID` | Secret | same | Issuer ID shown above the keys table |
| `APPLE_TEAM_ID` | Secret | same | Team ID from developer.apple.com > Membership |
| `ASC_APP_ID` | Variable (a secret also works) | testflight | `6847054623`; the workflow falls back to it |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Secret, optional | play-internal | Whole Google Play service account JSON. Not needed if the key is uploaded to expo.dev instead |
| `APPLE_TEAM_TYPE` | Variable, optional | app-build, testflight | Only if the team is not a company: `INDIVIDUAL` |

### What runs automatically

| Workflow | Starts on | Does |
| --- | --- | --- |
| `ci.yml` | push to `main`, any PR | Typecheck, crypto/mobile/API tests (memory and Postgres), Docker image `/health` check |
| `deploy-test-server.yml` | push to `main` or `prototype-v1` touching API, contract, Dockerfile, fly.toml | `flyctl deploy --remote-only`, then waits for `/health` |
| `expo-update.yml` | push to `main` or `prototype-v1` touching the app or packages | `eas update --channel preview` (code-only changes reach phones) |
| `app-build.yml` | push touching native files (package.json, app.json, app.config.js, eas.json, modules, google-services.json) | EAS Build: Android APK + iPhone ad hoc, waits for result |
| `testflight.yml` | tag `testflight-*`, or manual once on the default branch | Store build + `eas submit` to TestFlight |
| `play-internal.yml` | tag `play-*`, or manual once on the default branch | Android App Bundle + `eas submit` to Google Play internal testing |

## Expo and EAS (app delivery)

The app ships through Expo: EAS Update pushes JavaScript changes to the `preview` channel, and EAS Build makes the installable Android and iPhone apps. Every build listens to `preview`, so only native changes need a new install.

### One-time setup (done)

1. Create the Expo account `arunshankarb` at expo.dev.
2. expo.dev > Account settings > Access tokens > create a token. Save it in GitHub as the secret `EXPO_TOKEN`.
3. Run **Publish app for testers (EAS Update)** in GitHub Actions. On its first run it created the project `familyvault` and its id `7183b8e6-0640-4ada-9a6d-bb08f2cfc5da`, now in `apps/mobile/app.json` (`extra.eas.projectId` and `updates.url`).
4. Keep `runtimeVersion` as `{ "policy": "sdkVersion" }`. Expo Go needs it, and the workflow fails if it changes.

### Opening the app

- **Expo Go link:** `exp://u.expo.dev/7183b8e6-0640-4ada-9a6d-bb08f2cfc5da?channel-name=preview&runtime-version=exposdk:58.0.0`. Expo Go only opens EAS updates for projects the signed-in Expo account owns or whose Expo organization it belongs to, so other testers need to be added to an organization that owns the project (not set up yet).
- **Installed builds:** expo.dev > Projects > familyvault > Builds > latest Android or iOS > Install.

### Profiles in apps/mobile/eas.json

| Profile | Makes | Channel |
| --- | --- | --- |
| `preview` | Android APK and iPhone ad hoc build (internal distribution) | `preview` |
| `preview-simulator` | iOS Simulator build (Mac only) | `preview` |
| `testflight` | Store-signed iPhone build, build number auto-incremented | `preview` |
| `playstore` | Android App Bundle (.aab) for Google Play, version code auto-incremented; submit profile `playstore` sends it to the internal testing track | `preview` |

### Redo it from your own computer

```
cd apps/mobile
npx eas-cli@latest login            # as arunshankarb
npx eas-cli@latest whoami
grep projectId app.json            # must show 7183b8e6-...
npx eas-cli@latest update --channel preview --environment preview --message "manual"
npx eas-cli@latest build -p android --profile preview
```

Always run EAS commands from `apps/mobile` of a clone of this repository. Elsewhere, EAS creates a new project (see Gotchas).

## Fly.io test server

The API runs on Fly as `familyvault-test` in Singapore (`sin`) with Fly Managed Postgres, and redeploys itself on every push that touches the API. Fly's Sydney region no longer takes new Managed Postgres, so this is acceptable for made-up data only; real data needs an Australian host such as AWS ap-southeast-2.

### One-time setup (done)

1. Install flyctl (`brew install flyctl` on Mac, `winget install flyctl` or `iwr https://fly.io/install.ps1 -useb | iex` on Windows), then `fly auth login`.
2. From the repository root: `fly apps create familyvault-test`. If you ever rename it, change `fly.toml` and `extra.apiUrl` in `apps/mobile/app.json`.
3. Database: `fly mpg create --name familyvault-db --region sin` (smallest plan), then `fly mpg attach <cluster id> -a familyvault-test`, which sets `DATABASE_URL`.
4. Secrets (choose your own values, never commit them):

   ```
   fly secrets set -a familyvault-test DEV_AUTH_SECRET=$(openssl rand -hex 32) TEST_ACCESS_CODE=<tester code> ADMIN_ACCESS_CODE=<long staff code>
   ```
5. Verification key for proof uploads: `npm run admin -w @familyvault/api -- keygen`, then `fly secrets set -a familyvault-test VERIFIER_PUBLIC_KEY=<public key>`. The private key stays on your own computer only.
6. First deploy: `fly deploy`, then check https://familyvault-test.fly.dev/health shows `"status":"ok"`.
7. Auto deploys: `fly tokens create deploy -x 999999h` and save the whole output in GitHub as the secret `FLY_API_TOKEN`.

### Server settings

Plain settings live in `fly.toml` under `[env]`. Secrets live in Fly (dashboard > familyvault-test > Secrets, or `fly secrets list`).

| Name | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Fly secret (set by `mpg attach`) | Postgres connection |
| `DEV_AUTH_SECRET` | Fly secret | Signs sessions while `DEV_AUTH=true` (32+ chars) |
| `TEST_ACCESS_CODE` | Fly secret | Code testers type on the welcome screen (8+ chars) |
| `ADMIN_ACCESS_CODE` | Fly secret | Staff scripts (16+ chars) |
| `AUTH_TOKEN_SECRET` | Fly secret | Signs our own sessions once `DEV_AUTH` is turned off (32+ chars) |
| `VERIFIER_PUBLIC_KEY` | Fly secret | Proof documents are encrypted to it |
| `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Fly secrets | File storage, see AWS S3 |
| `NODE_ENV=staging`, `DEV_AUTH=true`, `BLOB_STORE=auto`, `MAX_FILE_BYTES`, `EMERGENCY_WAIT_HOURS=1`, `CHECKIN_MIN_HOURS=0.05` | fly.toml | Test-server behaviour |
| `APPLE_AUDIENCES`, `GOOGLE_CLIENT_IDS`, `MICROSOFT_CLIENT_IDS` | fly.toml | Sign-in client IDs (public) |

The machine is kept running (`auto_stop_machines = 'off'`, `min_machines_running = 1`, about US$3 to 4 a month) so the inactivity check-in timer fires even when nobody has the app open.

### Useful commands

- `fly logs -a familyvault-test`: look for `Push` (notification results) and `SignIn` (why a sign-in was refused).
- `fly secrets list -a familyvault-test`: names only, never values.
- `API_URL=https://familyvault-test.fly.dev TEST_ACCESS_CODE=... ADMIN_ACCESS_CODE=... npm run admin -w @familyvault/api -- list` (also `verify <id>`, `proof <id>`, `feedback`).
- Point a local app at the test server: `npm run mobile:test-server` (Mac/Linux shell).

## AWS S3 file storage

Encrypted photos and PDFs on the test server go to the S3 bucket `family-safe-vault-dev`. The phone uploads ciphertext straight to the bucket through short-lived signed links that the API issues after checking access. Uploads were confirmed working on 2026-12-13.

### One-time setup (done)

1. AWS console > S3 > Create bucket `family-safe-vault-dev`. Keep **Block all public access** on, and default encryption SSE-S3. CORS is not needed, because uploads come from the native app.
2. IAM > Users > create a user for the API (no console access). Attach an inline policy that allows only:
   - `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` on `arn:aws:s3:::family-safe-vault-dev/vaults/*`
   - `s3:ListBucket` on `arn:aws:s3:::family-safe-vault-dev`, limited to the `vaults/*` prefix
3. Create an access key for that user ("Application running outside AWS").
4. Put the bucket and key into Fly as secrets: `S3_BUCKET`, `S3_REGION` (the bucket's region), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (done in the Fly dashboard). With `BLOB_STORE=auto` the API uses the bucket when one is set, otherwise Postgres.

### Check it

```
API_URL=https://familyvault-test.fly.dev TEST_ACCESS_CODE=... npm run storage-check -w @familyvault/api
```

`GET /health` also reports `storage: bucket | database | disk`.

Before real users: a bucket in `ap-southeast-2` (Sydney) with versioning on, next to an Australian API and database.

## Android: Firebase, push and the keystore

Android testers install our own APK, because Expo Go on Android cannot receive push. Push goes Expo push service > Firebase Cloud Messaging (FCM V1) > phone. Android push was confirmed working on 2026-12-13.

### One-time setup (done)

1. Firebase console > Add project (Analytics off): `familyvault-d77e1`. Add app > Android, package `com.familyvault.prototype`.
2. Download `google-services.json` into `apps/mobile/`. It identifies the app and is not a secret, so it is committed. `app.config.js` adds it to the build when the file exists.
3. Firebase > Project settings > Service accounts > **Generate new private key**. This file IS secret.
4. On your computer, in `apps/mobile`: `npx eas-cli@latest credentials`, then Android > `preview`:
   - **Keystore** > set up a new one. EAS made and keeps the upload keystore (`familyvault-preview`). Never delete it: a new keystore means testers must uninstall before installing.
   - **Google Service Account** > "Manage your Google Service Account Key for Push Notifications (FCM V1)" > upload the file from step 3. Then delete that file from your computer.
5. Build: GitHub > Actions > **Build app for testers (EAS Build)** runs by itself on native changes, or locally `npx eas-cli@latest build -p android --profile preview`.
6. Install: open the build page on the phone (expo.dev > familyvault > Builds > Android) > Install, and allow the browser to install apps.

### Checks

- In the app: Settings > **Test notifications** sends a test push and shows Expo's delivery result.
- Late alerts: on the phone, Settings > Apps > FamilyVault > Battery > **Unrestricted**.
- The keystore's SHA-1 (needed for the Google Android sign-in client): `npx eas-cli@latest credentials -p android` > preview.

## iPhone: Apple Developer, ad hoc builds and TestFlight

iPhone builds now run from GitHub on Expo's servers with no Mac, using an App Store Connect team API key (confirmed with build d273cc28 on 2026-12-14). Two routes reach testers: ad hoc builds for registered iPhones, and TestFlight for anyone with an invite.

### Apple Developer account (done)

Paid Apple Developer Program membership, team type **Company/Organization**. The workflows default to that type, so `APPLE_TEAM_TYPE` is not needed.

### First ad hoc build from a Mac (done once, now only for new phones)

The very first iPhone build had to be run on a Mac with an Apple login. It created the distribution certificate, the ad hoc provisioning profile and the push (APNs) key, which EAS keeps.

1. `git clone -b prototype-v1 https://github.com/arunshankar22/family-vault.git fv && cd fv && npm install && cd apps/mobile`
2. `npx eas-cli@latest login` (as arunshankarb).
3. Register each iPhone: `npx eas-cli@latest device:create` > **Website**. Open the link on the iPhone in Safari, allow the profile, then Settings > General > VPN & Device Management > install.
4. On the iPhone: Settings > Privacy & Security > **Developer Mode** on, restart.
5. `npx eas-cli@latest build -p ios --profile preview`. Sign in to Apple, pick the team, say **Yes** to a distribution certificate, a provisioning profile (select the iPhones) and a new Apple Push Notifications key.

Today a new tester iPhone needs only step 3. The next GitHub build adds it to the profile.

### App Store Connect API key (done)

1. App Store Connect > Users and Access > Integrations > App Store Connect API > **Team Keys** > **+**. Name "EAS", access **Admin**. Download the `.p8` (only possible once).
2. GitHub secrets: `ASC_API_KEY_P8` (whole file, including BEGIN/END lines), `ASC_KEY_ID`, `ASC_ISSUER_ID`, `APPLE_TEAM_ID` (developer.apple.com > Account > Membership details).
3. Never paste the `.p8` into chat or commit it. `app-build.yml` writes it to a temp file per job and passes `--refresh-ad-hoc-provisioning-profile`, which also adds new capabilities such as Sign in with Apple.

### TestFlight

1. App Store Connect > Apps > **+** > New App: iOS, bundle ID `com.familyvault.prototype`, SKU `familyvault`. Created as "FamilyVault Prototype", Apple ID `6847054623`.
2. GitHub > Secrets and variables > Actions > **Variables** > `ASC_APP_ID` = `6847054623`. The workflow also accepts a secret and falls back to this number.
3. Start a build: GitHub > Releases > Draft a new release > Choose a tag > type `testflight-N` > Create new tag > set **Target** to the branch that has `testflight.yml` (today `claude/project-thread-zea11i`; `prototype-v1` or `main` once PR 2 is merged) > Publish. From a terminal: `git tag testflight-N <branch> && git push origin testflight-N`. Once the workflow is on the default branch, Actions > **Send iPhone app to TestFlight** > Run workflow also works.
4. After Apple processes it (5 to 30 minutes): App Store Connect > TestFlight > answer **export compliance** for the build (standard encryption to protect user data).
5. Testers: Internal Testing group (App Store Connect users, no review), or External Testing group (needs Test Information and a short Beta App Review; give the reviewer the tester access code), then the public link.

TestFlight builds listen to `preview`, so code-only changes still arrive by update.

## Android: Google Play internal testing

Play's internal testing track is Android's TestFlight. Testers join once from an opt-in link, install FamilyVault from the Play Store, and the Play Store then installs every new build by itself, native changes included. Up to 100 testers, no review, usually available within minutes. Workflow: `play-internal.yml` (eas.json profile `playstore`).

### One-time setup

1. **Developer account (done).** play.google.com/console > sign up (one-time US$25). Choose Personal or Organization; Google verifies your identity (and the organization's D-U-N-S number for Organization), which can take a few days. New personal accounts must run a closed test with 12 testers for 14 days before *production*; internal testing has no such wait.
2. **Create the app (done).** Play Console > **Create app**:
    - App name: `FamilyVault` (can change later)
    - Package name: `com.familyvault.prototype`. It must match exactly, because the Android build, push alerts and Google sign-in all use it. Google never lets you change it once a build is uploaded. Users don't see it in the app, but "prototype" shows in the Play Store web link. Fine for testing; a cleaner name such as `com.familyvault.app` for the public launch means switching the setup first.
    - App or game: App. Free or paid: Free (subscriptions inside the app are still possible later). Accept the declarations.
3. **Service account key (done 2026-12-23).** It lets GitHub upload builds for you.
    - Create it in Google Cloud: [Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=familyvault-d77e1) in the `familyvault-d77e1` project > **Create service account**, name `play-upload`, finish without adding roles. Copy its email address. Its menu > **Manage keys > Add key > Create new key > JSON** downloads the key file.
    - Enable the [Google Play Android Developer API](https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com?project=familyvault-d77e1) for that project.
    - Give it access in Play Console: [Users and permissions](https://play.google.com/console/users-and-permissions) > **Invite new users** > paste the service account's email > **App permissions** > add FamilyVault and tick View app information (read-only), Edit and delete draft apps, Release apps to testing tracks, and Manage testing tracks and edit tester lists > **Invite user**. The production release permission is left off; the first internal testing upload (2026-12-23) worked without it.
    - Upload the key: [expo.dev](https://expo.dev/accounts/arunshankarb/projects/familyvault/credentials) > **Credentials > Android > com.familyvault.prototype** > Google service account key for **Play Store submissions** (not the FCM push key already there). Alternatively save the whole file as the GitHub secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Keep the file private: never paste it in chat or commit it.
    - Source: Expo's [Creating a Google Service Account](https://github.com/expo/fyi/blob/main/creating-google-service-account.md).
4. **First build.** GitHub > Actions > **Send Android app to Google Play internal testing** > Run workflow (branch `main`), or publish a release with a new tag `play-N` targeting `main`. The bundle is signed with the same EAS keystore as the APK; Play keeps it as the *upload key* and re-signs the app with its own *app signing key* (Play App Signing, on by default).
   The first run (2026-12-23, version code 2) went straight to a completed internal release. If a run ever says it uploaded a **draft**, finish it once by hand: Play Console > Test and release > Testing > Internal testing > Edit release > Next > Save and publish.
5. **Google sign-in on the Play build.** Because Play re-signs the app, add a second Google Android client: Play Console > Test and release > App integrity > App signing > copy the **App signing key certificate SHA-1**. Google Cloud > Google Auth Platform > Clients > Create > Android, package `com.familyvault.prototype`, that SHA-1. Keep the existing client (it still covers the APK). Nothing changes in the app or server. Without it, Google sign-in shows "developer error" in the Play build only.
6. **Testers.** Play Console > Internal testing > **Testers** > Create email list, add each tester's Google account (the one signed in to Play on their phone) > Save. Copy the **opt-in link** ("Join on the web") and send it, or a QR code of it. Each tester opens it, taps Accept, then Download it on Google Play.

### Gotchas

- A phone that has the APK from expo.dev must **uninstall it first**: the Play version is signed with a different key, so Android refuses to install it over the APK. Testers then sign in again and use "Using a new phone?" with their recovery kit, as on a new phone (the vault is kept on the server).
- Testers must open the opt-in link while signed in to the same Google account that is on the tester list.
- The Play listing may say "item not found" for up to an hour after the very first release.
- Code-only changes still arrive by EAS Update (channel `preview`), so a new `play-N` release is only needed for native changes.

## Sign in with Apple, Google and Microsoft

The phone gets an ID token from the provider, and our API checks it against the provider's public keys and the client IDs below, then issues its own session. Client IDs are public, so they sit in `apps/mobile/app.json` (`extra.auth`) and `fly.toml`. No client secret is used anywhere. These buttons appear only in installed builds, not in Expo Go.

| Provider | Client ID(s) | In app.json | In fly.toml |
| --- | --- | --- | --- |
| Apple | bundle `com.familyvault.prototype` | `ios.usesAppleSignIn: true` | `APPLE_AUDIENCES` |
| Google Web | `529420161586-4m8o7oloc5h1q4k451df4s8de7fldsis.apps.googleusercontent.com` | `googleWebClientId` | `GOOGLE_CLIENT_IDS` |
| Google iOS | `529420161586-1hi45h4786g9cmp11sv92sqc4d1stje2.apps.googleusercontent.com` | `googleIosClientId` | `GOOGLE_CLIENT_IDS` |
| Google Android | `529420161586-tf14u6e9g6fup0ep0p9rlqspkg08gt0a.apps.googleusercontent.com` | `googleAndroidClientId` | not needed (Android tokens carry the Web client ID) |
| Microsoft | `351e7ce1-3896-483d-ada8-d99086f14bc1` | `microsoftClientId` | `MICROSOFT_CLIENT_IDS` |

### Apple (done)

Nothing to set up in the portal. The capability is added to the App ID by the iPhone build (`usesAppleSignIn` in app.json, synced by the App Store Connect key).

### Google (done)

1. console.cloud.google.com > new project "FamilyVault" > **Google Auth Platform**: Branding (app name, support email).
2. **Audience**: External, Testing; add tester Google emails as test users.
3. **Clients** > create three:
   - **Web application**: no redirect URL. The server checks sign-ins against it.
   - **iOS**: bundle ID `com.familyvault.prototype`. `app.config.js` turns it into the reversed URL scheme for the Google sign-in plugin.
   - **Android**: package `com.familyvault.prototype` and the SHA-1 of the EAS `preview` keystore (`npx eas-cli@latest credentials -p android`). A wrong SHA-1 shows "developer error".
4. Put the IDs in `app.json` and `fly.toml` (above), then rebuild.

### Microsoft (done)

1. A personal Microsoft account (Outlook/Hotmail) has no Entra directory, and the portal fails with "account does not exist in tenant Microsoft Services". Fix: sign up at azure.microsoft.com/free with the same account (card check only; app registration is free). This creates a Default Directory.
2. portal.azure.com > Microsoft Entra ID > App registrations > **New registration**: name FamilyVault; supported accounts "Any Entra ID tenant + personal Microsoft accounts"; redirect **Public client/native (mobile & desktop)** `familyvault://auth`.
3. Copy the Application (client) ID into `app.json` and `fly.toml`. No secret.

### Troubleshooting

`fly logs -a familyvault-test` and look for `SignIn`: the server logs why each refused sign-in failed (audience, nonce, expiry).

## Run it locally on Mac and Windows

The API and the app run on both Mac and Windows. iPhone builds and the iOS Simulator need a Mac; on Windows, use an Android emulator, a real phone with Expo Go, or EAS Build in the cloud for iPhone.

### Prerequisites

| Tool | Mac | Windows |
| --- | --- | --- |
| Git | `xcode-select --install` or `brew install git` | git-scm.com installer (or `winget install Git.Git`) |
| Node.js 22 or newer | `brew install node@22` or nodejs.org | nodejs.org LTS installer (or `winget install OpenJS.NodeJS.LTS`) |
| Docker (for Postgres, optional) | Docker Desktop | Docker Desktop (WSL 2 backend) |
| Expo Go on your phone | App Store / Google Play | same |
| Android emulator (optional) | Android Studio + an emulator (AVD), JDK 17 | same; set `ANDROID_HOME` and add `platform-tools` to PATH |
| iOS Simulator / iPhone dev build | Xcode from the App Store, then `sudo xcodebuild -license accept` | not possible; use EAS Build |
| EAS CLI | used through `npx eas-cli@latest` | same |
| flyctl (only for the server) | `brew install flyctl` | `winget install flyctl` |

### 1. Get the code and install

```
git clone -b prototype-v1 https://github.com/arunshankar22/family-vault.git fv
cd fv
npm install
npm run build:packages
```

Pick a folder path with no spaces or trailing spaces.

### 2. Database (optional)

Without a database the API uses an in-memory store, which is fine for trying things (data is lost on restart). For Postgres:

- `npm run db:up` starts Postgres 16 in Docker (user, password and database all `familyvault`, port 5432).
- Then uncomment `DATABASE_URL=postgres://familyvault:familyvault@localhost:5432/familyvault` in `apps/api/.env`.
- No Docker: install PostgreSQL 16 (Postgres.app on Mac, the EDB installer on Windows), create that user and database, and use the same URL.

### 3. Run the API

Mac (Terminal):

```
cp apps/api/.env.example apps/api/.env
npm run api:dev            # http://localhost:3000
```

Windows (PowerShell):

```
Copy-Item apps/api/.env.example apps/api/.env
npm run api:dev
```

The example `.env` turns on test sign-in by name (`DEV_AUTH=true`) and 3-minute waiting periods. Check http://localhost:3000/health.

### 4. Run the app

**Expo Go (quickest, no build).** Phone and computer on the same Wi-Fi.

```
cd apps/mobile
npx expo start
```

Scan the QR code (iPhone Camera, or inside Expo Go on Android). If the phone can't reach the API, allow Node through the firewall (Windows asks the first time; choose Private networks) or set the API address yourself:

- Mac: `EXPO_PUBLIC_API_URL=http://<your-ip>:3000 npx expo start`
- Windows PowerShell: `$env:EXPO_PUBLIC_API_URL="http://<your-ip>:3000"; npx expo start`
- Blocked networks: `npx expo start --tunnel`

Expo Go limits: JavaScript encryption with a lighter passphrase setting, no Face ID, no scanning or on-device AI, no Apple/Google/Microsoft sign-in, and no push on Android. Use test sign-in by name.

**Against the hosted test server** instead of a local API: Mac `npm run mobile:test-server`; Windows `$env:EXPO_PUBLIC_API_URL="https://familyvault-test.fly.dev"; npm run mobile`. Type the tester access code on the welcome screen.

**Android emulator.** Start an emulator from Android Studio > Device Manager, then in `apps/mobile` press `a` in `npx expo start` (Expo Go), or build the full app locally with `npx expo run:android` (needs Android Studio, JDK 17 and `google-services.json`, which is committed).

**iOS Simulator (Mac only).** Press `i` in `npx expo start` (Expo Go), or `npx expo run:ios` for a full local build. For a simulator build from EAS: `npx eas-cli@latest build -p ios --profile preview-simulator`.

**A real iPhone with the full app.** Use the EAS builds (iPhone section) from any computer. Local `npx expo run:ios --device` needs a Mac with Xcode and the phone registered.

### 5. Tests

```
npm test                     # crypto, mobile parser, API on the in-memory store
npm run typecheck
```

API tests on Postgres: Mac `TEST_DATABASE_URL=postgres://familyvault:familyvault@localhost:5432/familyvault npm test -w @familyvault/api`; Windows `$env:TEST_DATABASE_URL="postgres://..."; npm test -w @familyvault/api`.

Commands written as `NAME=value npm run ...` in the README work in Mac Terminal, Git Bash and WSL. In PowerShell, set `$env:NAME="value"` first, then run the command.

### Handy scripts

- `npm run admin -w @familyvault/api -- list | verify <id> | proof <id> | keygen | feedback`
- `npm run storage-check -w @familyvault/api`
- `npm run build:pdf-viewer -w @familyvault/mobile` (regenerates the in-app PDF viewer)
- `npx expo install <package>` in `apps/mobile` (never plain `npm install` for Expo packages)

## Releasing changes to testers

Most changes reach testers with no new build. Once a change is merged into `prototype-v1`, GitHub publishes the app update (`expo-update.yml`) and redeploys the server (`deploy-test-server.yml`) by itself.

| Change | New build? | How testers get it |
| --- | --- | --- |
| Wording, screens, app logic (JavaScript/TypeScript only) | No | EAS Update to `preview`. Testers fully close the app and reopen it, sometimes twice (it downloads on one open and applies on the next) |
| Server (API) only | No | Fly deploy; live within minutes |
| Native: new native package, `app.json` / `app.config.js` / `eas.json`, `modules/`, icon or splash, permissions | Yes | `app-build.yml` makes new Android and ad hoc iPhone builds; for TestFlight, publish a new `testflight-N` release; for Google Play, a new `play-N` release |

To check a release went out: GitHub > Actions, look for green runs of **Publish app for testers (EAS Update)** and **Deploy test server (Fly.io)** on the merge commit.

## TestFlight external testing: Test Information form

App Store Connect > the app > TestFlight > Test Information asks for these before the first external build goes to Beta App Review. Paste the text below as it is. Never write the real tester access code in this guide; type it only into App Store Connect.

### Beta App Description (up to 4,000 characters)

Paste this:

```
FamilyVault is a secure family vault for Australian families. It keeps important records, such as IDs, insurance, banking, wills and key contacts, encrypted on your phone. It also lets you choose trusted family members to get access in an emergency, after a waiting period you can cancel. This is an early test version, so please use synthetic (fake) data only. The app can load a sample family for you from Settings. Please try adding records, inviting a nominee, and the emergency request flow, and tell us what confused you through Settings > Send feedback.
```

### Feedback Email

An inbox you check, ideally a shared one like a founders address rather than a personal one.

### Contact Information

Your own first name, last name, phone number and email. Apple uses these only if the reviewer needs to reach you.

### Sign-in Information

Tick **Sign-in required**. The test server accepts sign-in by name plus the test access code:

- **User Name:** a name like `AppReview`
- **Password:** your `TEST_ACCESS_CODE` (the Fly secret; never written here)

Add this note for the reviewer:

```
On the welcome screen, first enter the password above in "Tester access code" at the top. Then type the user name under "Test sign-in by name" and tap Continue. You can also use Sign in with Apple after entering the same code. The app then asks you to choose your own passphrase and shows a recovery key. Once inside, go to Settings > Load a sample family to see a filled-in vault. Please use synthetic data only.
```

The code has to go in first: Apple sign-in and test sign-in both need it. A dedicated reviewer account with sample data already loaded is possible if Apple’s reviewer struggles; it isn’t set up yet.

### What to Test

Apple’s help text: “Let your testers know what you would like them to test in this build. This information will be available to testers in all groups who have access to this build.” Language: English (Australia). Paste this:

```
Thanks for testing FamilyVault! Please use synthetic (fake) data only. You can load a sample family from Settings.

Please try:
1. Signing in with Apple, Google or Microsoft, and setting up your vault.
2. Adding records and uploading a document or photo, then opening it.
3. Inviting a family member as a nominee and checking what they can see.
4. Starting an emergency request from the nominee's side, then cancelling it during the waiting period.
5. Adding a child's vault and trying the handover.
6. Turning on notifications and sending a test from Settings.

Tell us anything that confused you or went wrong in Settings > Send feedback. Test accounts may be wiped at any time.
```

Leave **Automatically notify testers** ticked so testers get an email when the build is ready. The TestFlight workflow can’t fill What to Test itself (that needs Expo’s Enterprise plan), so its run summary also shows suggested text.

### Review time

The first external build usually takes 1 to 2 days in Beta App Review, and longer over Christmas and New Year. Later builds of the same version are often approved faster. Internal testers (App Store Connect users) need no review at all.

## Gotchas we hit

| What happened | Why | Fix |
| --- | --- | --- |
| A command or setting failed although it looked right | A trailing space in a folder path or a pasted value (path, ID, secret) | Retype or trim it; keep folder paths free of spaces; quote paths that have them |
| iOS build created a new Expo project "family-vault" and failed at Bundle JavaScript | EAS ran in a folder not linked to our project, so it made a new one | Run EAS only from `apps/mobile` of a fresh clone; `grep projectId app.json` must show `7183b8e6-...`; delete the stray project on expo.dev (Project settings > Delete) |
| A phone never got updates | Its build came from the stray project, which listens to a different update URL | Reinstall a build from the `familyvault` project |
| Release `testflight-1` started nothing | The tag pointed at the first commit on `main`, which has no `testflight.yml` | Set the release **Target** to the branch that has the workflow (`claude/project-thread-zea11i` today) |
| TestFlight run stopped: app ID empty | `ASC_APP_ID` was saved as a secret or under an environment, while the workflow read only variables | Workflow now reads variable, then secret, then falls back to `6847054623` |
| "Run workflow" button missing in Actions | `workflow_dispatch` only shows for workflows on the default branch (`main`) | Use a tag or a push until the workflow is merged to `main` |
| Update published but the phone shows old code | Expo downloads an update on one open and applies it on the next | Swipe the app away, open, wait about 10 seconds, swipe away, open again |
| Late push alerts | The Fly machine slept, so the check-in sweep didn't run | Machine kept on in `fly.toml`; on Android set battery to Unrestricted |
| iOS build failed with `RCTCxxBridge` | `react-native-libsodium` uses an old bridge iOS no longer has | Excluded on iOS (`react-native.config.js`); iOS uses the JS crypto. Revisit before real users |
| iOS build failed after adding Sign in with Apple | The profile lacked the capability and GitHub had no Apple login | App Store Connect API key secrets plus `--refresh-ad-hoc-provisioning-profile` |
| Microsoft portal: "account does not exist in tenant Microsoft Services" | Personal Microsoft accounts have no Entra directory | Create a free Azure account with the same login first |
| Google sign-in "could not be checked" on iPhone | Google's iOS SDK adds its own nonce | API checks the Google nonce only when the app sent one |
| Google on Android says "developer error" | Android client SHA-1 doesn't match the APK keystore | Copy the SHA-1 from `eas credentials -p android` > preview |
| Google on Android says "developer error" only in the Play Store version | Play re-signs the app with its own key | Add an Android client with the Play **app signing** SHA-1 (Google Play internal testing, step 5) |
| Microsoft button missing in Expo Go | Expo Go can't receive the `familyvault://auth` redirect | Use an installed build |
| GitHub timed out adding a variable | GitHub UI hiccup | Retry later; `APPLE_TEAM_TYPE` isn't needed for our company team anyway |

### Rules to keep

- Never paste keys (`.p8`, Firebase service account, AWS keys, access codes) into chat or commit them. GitHub, Fly and EAS hold them.
- Keep `runtimeVersion` as `{ "policy": "sdkVersion" }`.
- Only native changes need a new build; everything else ships by EAS Update.
- Synthetic data only until the server is in Australia and has had a security review.
