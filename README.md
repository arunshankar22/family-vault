# FamilyVault

An end-to-end encrypted family vault. The **Keeper** records what the family would need in an emergency. **Nominees** (Successors) are set up in advance and get access only after an emergency is confirmed. Every record is encrypted on the phone, and the server never sees anything readable.

> **Prototype: synthetic data only.** Do not store real account numbers, passwords or documents until the company, insurance and an independent penetration test are in place.

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/contract` | OpenAPI 3.1 spec (`openapi.yaml`), the single source of truth, plus generated TypeScript types |
| `packages/crypto` | Client-side encryption core: Argon2id, XChaCha20-Poly1305, sealed-box key sharing, recovery keys |
| `apps/api` | NestJS API with pluggable storage (PostgreSQL or in-memory) and pluggable file storage. Holds ciphertext only |
| `apps/mobile` | Expo (React Native) app for iOS and Android, styled with the 3S Tech / AdElevate theme |

## How the security model works

```
passphrase --Argon2id--> key --> account private key  (also locked by the printed recovery key)
layer key (one per vault for each of layers 1, 2 and 3) --sealed to--> each member's public key
item key (one per record) --locked by--> layer key
record JSON (title, category, notes...) --locked by--> item key, bound to vault, item and layer
```

* The server stores public keys, wrapped keys and ciphertext. Titles, categories and institution names are encrypted too.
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

The app uses native libsodium (`react-native-libsodium`), so it needs a **development build**. Expo Go will not work. To point the app at another API host (for example a real phone on your Wi-Fi), set `EXPO_PUBLIC_API_URL=http://<your-ip>:3000`.

### Try the full emergency flow

1. On one simulator, sign in as **Arun**, choose a passphrase, save the recovery key and start a vault. Then go to **Settings → Load a sample family**.
2. On **Family → Invite a nominee**, create an invite for Priya and copy the code.
3. On a second simulator (or after signing out), sign in as **Priya**, set a passphrase and choose **Someone invited me**. Enter the code.
4. Open Arun's app again. His phone finishes sharing Priya's keys automatically.
5. As Priya, tap **I need access**. Arun sees the request and can stop it.
6. Verify the proof as staff: `npm run admin -w @familyvault/api -- list`, then `... -- verify <requestId>`.
7. After the waiting period (3 minutes with the example `.env`), pull to refresh in Priya's app. She sees the Successor home, the first-week guide and the records.

## Tests

```bash
npm test                                                     # crypto + API (in-memory store)
TEST_DATABASE_URL=postgres://... npm test -w @familyvault/api # API against PostgreSQL
npm run typecheck
```

## Not in this prototype yet

Real sign-in through an authorization server (Google, Apple, Microsoft with PKCE), proof-document upload encrypted to the verification team's key, push, SMS and email notifications, Google Drive and device-only storage, inactivity check-ins, safety mode, guardians and minors, hardware security keys, post-quantum key sharing, payments, and the web dashboard.
