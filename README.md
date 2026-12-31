# FamilyVault

An end-to-end encrypted family vault. The **Keeper** records what the family would need in an emergency. **Nominees** (Successors) are set up in advance and get access only after an emergency is confirmed. Every record is encrypted on the phone, and the server never sees anything readable.

> **Prototype: synthetic data only.** Do not store real account numbers, passwords or documents until the company, insurance and an independent penetration test are in place.

Full setup reference (accounts, servers, builds, local run on Mac and Windows): [docs/SETUP.md](docs/SETUP.md).

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/contract` | OpenAPI 3.1 spec (`openapi.yaml`), the single source of truth, plus generated TypeScript types |
| `packages/crypto` | Client-side encryption core: Argon2id, XChaCha20-Poly1305, post-quantum hybrid key sharing (X-Wing: ML-KEM-768 + X25519), recovery keys |
| `apps/api` | NestJS API with pluggable storage (PostgreSQL or in-memory) and pluggable file storage. Holds ciphertext only |
| `apps/mobile` | Expo (React Native) app for iOS and Android, styled with the 3S Tech / AdElevate theme |

## How the security model works

```
passphrase --Argon2id--> key --> account private keys  (also locked by the printed recovery key)
layer key (one per vault for each of layers 1, 2 and 3) --X-Wing hybrid--> each member's public keys
item key (one per record) --locked by--> layer key
record JSON (title, category, notes...) --locked by--> item key, bound to vault, item and layer
```

* The server stores public keys, wrapped keys and ciphertext. Titles, categories and institution names are encrypted too.
* **Post-quantum sharing.** Every account has an X25519 key and an X-Wing key (ML-KEM-768 combined with X25519). Keys shared with family, single records shared both ways, and proof documents for the verification team are wrapped with X-Wing, so they stay safe unless both ML-KEM and X25519 are broken. This guards against "harvest now, decrypt later". Accounts made by early test builds (bundle version 1) still work: they get their X-Wing key on the next passphrase unlock, along with a new recovery key, and other phones then re-wrap the keys they hold for them.
* **Nominees join in advance.** When a nominee accepts, the Keeper's phone seals the allowed layer keys to the nominee's public key. The server holds those sealed keys.
* **Emergency release** needs all three: a nominee request, a staff proof check (`admin.verify` scope), and the end of the waiting period (72 hours after a death, 168 hours otherwise). The Keeper is notified and can cancel at any time before release. Staff can release keys but never read them.
* Layers map to separate keys, so releasing layer 1 does not expose layer 3.
* Requests are checked against the OpenAPI schemas at runtime. A contract test fails the build if routes drift from the spec.

## Run it locally

Requirements: Node 22+, Docker (for PostgreSQL), and Xcode or Android Studio for a development build.

```bash
npm install
npm run build:packages            # generates contract types and builds the crypto package
npm run db:up                     # PostgreSQL in Docker
cp apps/api/.env.example apps/api/.env
npm run api:dev                   # http://localhost:3000
```

Mobile app:

```bash
cd apps/mobile
npx expo run:ios                  # or: npx expo run:android
```

Development builds use native libsodium (`react-native-libsodium`). Expo Go uses the JavaScript fallback described above. To point the app at another API host (for example a real phone on your Wi-Fi), set `EXPO_PUBLIC_API_URL=http://<your-ip>:3000`.

### Test on your phone with Expo Go (quickest)

Install **Expo Go** from the App Store or Google Play. Your phone and computer must be on the same Wi-Fi.

```bash
# Terminal 1: the API (in-memory store, no Docker needed)
npm install
npm run build:packages
cp apps/api/.env.example apps/api/.env
npm run api:dev

# Terminal 2: the app
cd apps/mobile
npx expo start
```

Scan the QR code with the iPhone Camera app, or from inside Expo Go on Android. The app finds the API automatically on your computer's port 3000. If the phone can't connect, allow Node through your computer's firewall, or set `EXPO_PUBLIC_API_URL=http://<your-computer-ip>:3000` before `npx expo start`. On a network that blocks devices from seeing each other, use `npx expo start --tunnel` (the API still needs to be reachable).

In Expo Go the app uses a pure-JavaScript version of the encryption (`@noble` libraries). Tests check that it is byte-for-byte compatible with libsodium. Its passphrase step is lighter (Argon2id, 16 MB) because JavaScript is slower. Development and store builds use native libsodium. Face ID unlock does not work in Expo Go, so use your passphrase there.

### Try the full emergency flow

1. On one simulator, sign in as **Arun**, choose a passphrase, save the recovery key and start a vault. Then go to **Settings → Load a sample family**.
2. On **Family → Invite a nominee**, create an invite for Priya and copy the code.
3. On a second simulator (or after signing out), sign in as **Priya**, set a passphrase and choose **Someone invited me**. Enter the code.
4. Open Arun's app again. His phone finishes sharing Priya's keys automatically.
5. As Priya, tap **I need access**. Arun sees the request and can stop it.
6. Verify the proof as staff: `npm run admin -w @familyvault/api -- list`, then `... -- verify <requestId>`.
7. After the waiting period (3 minutes with the example `.env`), pull to refresh in Priya's app. She sees the Successor home, the first-week guide and the records.

## Sharing and access rules

The app never shows layer numbers. The Keeper is asked once per vault "When can your nominees see your information?"
and can change the answer for any single record (`apps/mobile/src/lib/access.ts`).

- **Share now** is layer 1: a ready nominee sees it as soon as the Keeper's phone has finished setting up their access.
- **After an emergency** is layer 2, and the suggested answer: it unlocks only after an emergency request, with proof checked by our team and a waiting period the Keeper can cancel.
- **Sign-in and transfer steps, passwords and PINs** are always layer 3. They unlock with layer 2, and only for nominees the Keeper ticked "Include sign-in and transfer steps" for.
- **Vaults made before this** are asked the question on next open. Records keep the access they had. Sign-in steps move from layer 2 to layer 3.
- **One record, both ways.** Anyone with their own vault can share a single record (and its documents) with people linked to them: the Keeper with their nominees, and nominees with the Keeper. The phone seals that record's own key to the other person's public key, so nothing else in the vault is exposed. Saving the record again re-seals it for the same people.
- **Outside the family.** A link that expires (1, 7 or 30 days) and can be turned off. The phone seals the record with a fresh key that lives only after `#` in the link, which browsers never send to the server; `/s/{id}` opens it in the browser. The Keeper can also make a PDF on the phone.
- **Proof documents** are encrypted on the phone to the verification team's public key (`VERIFIER_PUBLIC_KEY`). Staff open them with `npm run admin -w @familyvault/api -- proof <requestId>` and the private key, which never goes on the server.

## Hosted test server

The API ships as one container image (`Dockerfile` at the repository root) so testers can use the app without running anything themselves.

- Build: `docker build -t familyvault-api .` CI builds the image and checks `/health` on every push.
- Settings for the test server: `NODE_ENV=staging`, `DATABASE_URL`, `BLOB_STORE=postgres`, `DEV_AUTH=true`, `DEV_AUTH_SECRET` (32+ random characters), `TEST_ACCESS_CODE` (shared with testers), `ADMIN_ACCESS_CODE` (staff only), `EMERGENCY_WAIT_HOURS=168`, `EMERGENCY_WAIT_HOURS_DEATH=72` (or shorter while demoing), optionally `ACTIVITY_RETENTION_DAYS` (default 90).
- The image refuses `DEV_AUTH` when `NODE_ENV=production`. Name-based sign-in is for the synthetic-data prototype only; real sign-in (Google, Apple, Microsoft) replaces it before any real data.
- Testers type the access code on the welcome screen. Staff check proof with `API_URL=https://... TEST_ACCESS_CODE=... ADMIN_ACCESS_CODE=... npm run admin -w @familyvault/api -- list`.

### Set up the Fly.io test server (one time, about 15 minutes)

1. Install flyctl (`brew install flyctl`), then `fly auth login`.
2. From the repository root: `fly apps create familyvault-test` (if the name is taken, pick another and change it in `fly.toml` and `apps/mobile/app.json`).
3. Database: `fly mpg create --name familyvault-db --region sin` and choose the smallest plan. Then `fly mpg attach <cluster id> -a familyvault-test`, which sets `DATABASE_URL`. The app runs in `sin` too (`fly.toml`), next to the database.
   **Data residency:** Fly's Sydney region is closing and no longer takes new Managed Postgres clusters, so the test server lives in Singapore. That is acceptable only for synthetic data. Before any real user data, the API and database must move to an Australian host (for example AWS ap-southeast-2).
4. Secrets (choose your own codes):
   `fly secrets set -a familyvault-test DEV_AUTH_SECRET=$(openssl rand -hex 32) TEST_ACCESS_CODE=<code for testers> ADMIN_ACCESS_CODE=<long staff-only code>`
   For proof uploads, run `npm run admin -w @familyvault/api -- keygen`, then `fly secrets set -a familyvault-test VERIFIER_PUBLIC_KEY=<public key>`. Keep the private key on your own computer only. New verifier keys are X-Wing; an older X25519 verifier key keeps working until you replace it.
5. First deploy: `fly deploy`. Check `https://familyvault-test.fly.dev/health` shows `{"status":"ok"}`.
6. Automatic deploys: `fly tokens create deploy -x 999999h`, and save the whole output as the `FLY_API_TOKEN` secret in GitHub (repository Settings, Secrets and variables, Actions). Pushes to `main` or `prototype-v1` that touch the API then deploy by themselves.
7. Try it from your phone: `npm run mobile:test-server`, open in Expo Go, and type the tester access code on the welcome screen.

### Publish the app for testers (Expo Go, no laptop needed)

The app is published with EAS Update to the `preview` channel, pointed at the hosted test server. Testers open one link in Expo Go.

1. At expo.dev, open Account settings > Access tokens and create a token.
2. In GitHub, open Settings > Secrets and variables > Actions and add it as `EXPO_TOKEN`.
3. In GitHub Actions, run **Publish app for testers (EAS Update)** (or push a change to the app). On the first run it creates the Expo project `familyvault` under the token's account and publishes. The run summary shows the Expo Go link and the project id.
4. Open the link in Expo Go while signed in to the same Expo account. Expo Go only opens EAS updates for projects you own, or that belong to an Expo organization you are a member of, so testers need an Expo account added to the project's organization.

Without the `EXPO_TOKEN` secret the workflow fails with a clear error instead of skipping. Keep `runtimeVersion` as `{ "policy": "sdkVersion" }` (Expo Go needs it).

## Android app (push notifications)

Expo Go on Android cannot receive push notifications, so Android testers install our own app (APK).
It gets code changes from the same `preview` update channel as Expo Go, so a new build is only needed
when native parts change.

One-time setup (Expo account owner):
1. Firebase console > Add project (Analytics off) > Add app > Android, package `com.familyvault.prototype`.
   Download `google-services.json` and put it in `apps/mobile/` (it identifies the app; it is not a secret).
2. Firebase > Project settings > Service accounts > Generate new private key. This file IS secret.
3. On your computer, in `apps/mobile`: `npx eas-cli@latest credentials` > Android > preview >
   Keystore: set up a new one; then Google Service Account > "Manage your Google Service Account Key for
   Push Notifications (FCM V1)" > upload the private key file from step 2. Then delete that file.
4. GitHub > Actions > "Build Android app for testers" > Run workflow. Download the APK from expo.dev
   (Projects > familyvault > Builds) on the Android phone and install it.


The Keeper can turn on a regular check-in (Family > Inactivity check-in). Opening the app counts as checking in.

1. When a check-in is missed, the Keeper's phone reminds them (local notifications) and the server logs a reminder.
2. After the grace period, every ready nominee gets an emergency request (reason `inactivity`) with their own waiting period, which the Keeper sets per nominee (Family > tap a nominee). Checking in cancels those requests while they are still waiting.
3. Release still needs the usual rules: our team verifies a supporting document, and the waiting period ends without the Keeper cancelling.

Phones register an Expo push token after unlocking (`PUT /v1/me/push-token`), so nominees get a phone alert when a Keeper misses their check-ins, and the Keeper gets one when emergency access starts. Alert text is generic and never includes vault content. Push works in Expo Go on iPhone; Android needs a development build. `PUSH=off` keeps alerts in the server log only.

The server looks for missed check-ins every `CHECKIN_SWEEP_SECONDS` (60). `CHECKIN_MIN_HOURS` is the shortest interval, grace or waiting period allowed: 24 by default, `0.05` (3 minutes) on the test server so it can be tried quickly.

## Expiry and renewal reminders

Insurance (CTP included), bills, car registration and personal documents can have a date, and all but documents can repeat. The dates are encrypted like the rest of the record, so the server cannot send these reminders: each phone schedules its own (`apps/mobile/src/lib/reminders.ts`), and only for vaults the person keeps, not for nominees.

- Reminders come at 9 am, 30 days before, 7 days before and on the day (monthly dates skip the 30 days). Those for the same morning become one alert, and the text never names a record.
- The app icon shows how many records have had a reminder since the vault was last unlocked; unlocking clears it. iPhones show the number. Android phones show a number or a dot, depending on the phone.
- iPhones hold 64 scheduled alerts per app, so the nearest 50 are kept. They are worked out again whenever the vault is unlocked or changes, so a new phone needs the app opened once.
- A date typed as a plain detail before there was a date box ("Cover ends: 14/10/2027") counts when it is one clear date, and moves into the box the next time the record is saved. Anything else stays as typed.

## iPhone app

iPhone builds run on Expo's servers from GitHub (`.github/workflows/app-build.yml`), like Android.
To let them talk to Apple (add capabilities such as Sign in with Apple, and newly registered
iPhones, to the ad hoc provisioning profile) without a Mac, add an App Store Connect **team** API key:

1. App Store Connect > Users and Access > Integrations > App Store Connect API > Team Keys > **+**.
   Name it "EAS", access **Admin**, then download the `.p8` file (Apple lets you download it once).
2. GitHub > repository Settings > Secrets and variables > Actions > New repository secret:
   - `ASC_API_KEY_P8`: the whole contents of the `.p8` file, including the BEGIN/END lines
   - `ASC_KEY_ID`: the key's Key ID
   - `ASC_ISSUER_ID`: the Issuer ID shown above the keys table
   - `APPLE_TEAM_ID`: the Team ID from developer.apple.com > Account > Membership details
3. The workflow assumes a company/organization Apple team (ours). For an individual account, add a
   repository **variable** `APPLE_TEAM_TYPE` = `INDIVIDUAL`.

Never paste the `.p8` key into chat or commit it. A new tester iPhone still needs
`npx eas-cli@latest device:create` once; the next build from GitHub adds it to the profile.

## TestFlight (iPhone testers without registering their phones)

`.github/workflows/testflight.yml` builds a store-signed iPhone app and uploads it to TestFlight with the
same App Store Connect key as above. Testers install the free TestFlight app and open an invite or public link.
The build listens to the `preview` update channel, so code-only changes still arrive without a new build.

One-time setup (Apple account holder or Admin):
1. App Store Connect > Apps > **+** > New App: platform iOS, name "FamilyVault" (or any free name),
   bundle ID `com.familyvault.prototype`, SKU `familyvault`, Full Access.
2. Open the app > App Information and copy its **Apple ID** (a number). In GitHub > Settings > Secrets and
   variables > Actions > **Variables**, add `ASC_APP_ID` with that number. (It is not a secret.)
3. Start a build: push a tag beginning with `testflight-` (GitHub > Releases > Draft a new release >
   tag `testflight-1` > Publish), or run the workflow from the Actions tab once it is on the default branch.
4. When Apple has processed the build (5 to 30 minutes), App Store Connect > TestFlight: answer the
   **export compliance** question for the build (the app uses standard encryption to protect user data).
   Once the answer is settled we can add `ITSAppUsesNonExemptEncryption` to `app.json` so later builds skip it.
5. Testers:
   - **Internal** (up to 100 people who are users on the App Store Connect team): TestFlight > Internal Testing > **+** group, add them. No review.
   - **External** (up to 10,000, anyone with an email or a public link): TestFlight > External Testing > **+** group,
     add the build, fill in Test Information (contact, "what to test") and the review notes. The first build of
     each version goes through a short Beta App Review; give the reviewer the tester access code so they can sign in.
     Then turn on the **public link** and share it.

## Google Play internal testing (Android testers with automatic updates)

`.github/workflows/play-internal.yml` builds an Android App Bundle (`eas.json` profile `playstore`) and uploads
it to Google Play's internal testing track. Testers join once from an opt-in link and install from the Play Store,
which then updates the app automatically. Start it with a `play-N` tag or from the Actions tab.
One-time setup (Play Console account, service account key, second Google sign-in client, testers):
docs/SETUP.md > Android: Google Play internal testing.

Until then, Android testers can keep using the APK from `app-build.yml` (expo.dev > Builds > latest Android > Install).

## Tester feedback and crash reports

- **Settings > Send feedback** sends what the tester types, with the app version and phone OS, to `POST /v1/feedback`.
- **Crash reports**: errors nothing else caught (and screens that crash, which show a "Something went wrong"
  screen with Try again) are sent the same way. `src/lib/scrub.ts` removes emails, long numbers, link keys
  after `#`, query strings and long encoded values first. No third-party crash service, no device name.
  Testers can turn crash reports off in Settings. A report that cannot be sent waits on the phone until next sign-in.
- Read them in a browser: `https://familyvault-test.fly.dev/admin/feedback`, then enter the staff `ADMIN_ACCESS_CODE`
  (only on servers that have one; 10 wrong codes lock that address out for 15 minutes). Filter by feedback or crashes, or search.
- Or in Terminal: `API_URL=https://familyvault-test.fly.dev TEST_ACCESS_CODE=... ADMIN_ACCESS_CODE=... npm run admin -w @familyvault/api -- feedback`
  (add `--json` for the raw list). `fly logs` shows one line per report, without the text.
- First launch shows a one-time notice: synthetic data only, server outside Australia and not yet security-reviewed,
  accounts may be wiped. Bump `TEST_NOTICE_VERSION` in `src/lib/diagnostics.ts` to show it again.

## App appearance (staff)

- Switch the look for everyone at `https://familyvault-test.fly.dev/admin/appearance`, with the same staff `ADMIN_ACCESS_CODE`:
  black and white (the default) or emerald and gold. Phones pick it up the next time the app is opened, with no app update.
- Anyone can choose their own look in Settings > Appearance. That stays on their phone and overrides the staff choice.

## App activity (staff)

- Read it in a browser: `https://familyvault-test.fly.dev/admin/activity`, with the same staff `ADMIN_ACCESS_CODE`.
  It shows installs, sign-ins, active people per day, the most-visited screens, phones and app versions,
  and a timeline for each person (select them in the People list).
- **Installs**: the app makes a random install id on first launch and sends it to `POST /public/activity/install`
  (before anyone signs in). This is not a store download count; TestFlight and the EAS build page have their own.
- **Sign-ins, app opens and screens** go to `POST /v1/activity` in batches (every 30 seconds and when the app
  goes to the background). Screens are tracked automatically in `src/app/_layout.tsx` from the route pattern,
  for example `item/[id]`, so new screens need nothing added. The server refuses screen names with digits or capitals,
  so record ids cannot be sent.
- **Never sent**: vault contents, typed text, search terms, file names, family members' names. The person's own
  first name (kept on the phone) is sent so staff can tell testers apart.
- **Kept for 90 days**, then deleted by the server every 6 hours. Change with `ACTIVITY_RETENTION_DAYS`.
- The first-launch notice tells testers about this (`TEST_NOTICE_VERSION` 2).

## Scan a document (fills in its details)

Add document > **Scan and fill in details** opens the phone's document scanner (VisionKit on iPhone,
Google's ML Kit document scanner on Android), crops the pages, and reads the text **on the phone**
(Apple Vision / ML Kit text recognition). `src/lib/scan-parse.ts` turns that text into suggested
category, name, issuer, number and expiry for passports (machine-readable lines, with check digits),
Australian driver licences and Medicare cards, PAN and Aadhaar cards, birth certificates, degrees,
marksheets and payslips. The user sees the suggestions and taps "Fill in these details"; nothing is
saved until they tap Save. The text is never uploaded, logged or stored. Photos taken with the camera and
existing photos chosen from the library or Files are read the same way; PDFs are attached as they are.
"Scan or choose a policy or certificate" (Add, and Keeper home) does the same for records:
`src/lib/scan-records.ts` suggests category, provider, a one-line title and details (policy number, cover end,
premium, BSB and account number, member number, loan account, bill account).

Both are native modules, so this works only in the installed FamilyVault app, not in Expo Go
(the button explains that instead). Android: the APK workflow rebuilds by itself when native packages
change. iPhone needs its own build: `npx eas-cli@latest build -p ios --profile preview` (needs a paid
Apple Developer account and the phone registered with `eas device:create`), or `--profile preview-simulator`
for the iOS Simulator on a Mac (no camera there, but "Choose PDF" with an image is read the same way).
Parser tests: `npm test -w @familyvault/mobile`.

### Reading any document with the phone's own AI

When the phone has an on-device model, the text read from a scan is also given to it to pick out the
details of any document, whatever its layout: Apple Foundation Models (Apple Intelligence, iOS 26+, iPhone 15 Pro
or newer) or Gemini Nano (Android AICore; recent Pixel and Galaxy flagships). Local Expo module:
`apps/mobile/modules/on-device-ai` (Swift guided generation / ML Kit GenAI Prompt API). The model runs on the
phone; there is no cloud model and no fallback to one. Its answer is checked in `src/lib/ai-extract.ts`
(known categories, real dates, values must appear in the scanned text) and merged with the rules in
`src/lib/ai-merge.ts` (check-digit verified numbers from the rules win). Without a model the built-in rules are
used, and the suggestion card says which one read it. Android needs API 26+ (minSdk is 26).

## File storage

Photos and PDFs are encrypted on the phone. The server only ever stores ciphertext, and it keeps track of which files exist and who may open them.

To check a running server's storage end to end (throwaway test account, synthetic bytes):

```
API_URL=https://familyvault-test.fly.dev TEST_ACCESS_CODE=... npm run storage-check -w @familyvault/api
```

`GET /health` also says `storage: bucket | database | disk`.

* **Object storage (recommended).** With `BLOB_STORE=s3` (or `auto` with a bucket set), the phone asks the API for a short-lived signed link. The API checks access first. The phone then uploads the ciphertext straight to the bucket and calls `complete`, and it downloads the same way. The declared size and type are signed into the upload link. The bucket stays private. The adapter speaks the S3 API, so AWS S3, Cloudflare R2 and Tigris all work.
* **Database or disk.** With `BLOB_STORE=postgres` or `disk`, files go through the API as before. Files saved before a switch to object storage are still read from the database.
* **Test server:** run `fly storage create -a familyvault-test` once. Fly creates a Tigris bucket and sets `BUCKET_NAME`, `AWS_ENDPOINT_URL_S3` and the keys as secrets, and `BLOB_STORE=auto` picks it up.
* **Before real users:** use AWS S3 in `ap-southeast-2` (Sydney), next to the API and database. It is the option here that guarantees the data stays in Australia. Turn on default encryption, versioning and Block Public Access.

## Tests

```bash
npm test                                                     # crypto + API (in-memory store)
TEST_DATABASE_URL=postgres://... npm test -w @familyvault/api # API against PostgreSQL
npm run typecheck
```

## Not in this prototype yet

Real sign-in through an authorization server (Google, Apple, Microsoft with PKCE), proof-document upload encrypted to the verification team's key, push, SMS and email notifications, Google Drive and device-only storage, inactivity check-ins, safety mode, guardians and minors, hardware security keys, post-quantum key sharing, payments, and the web dashboard.
