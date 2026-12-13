/**
 * Checks file storage on a running server end to end, with a throwaway test account:
 * encrypts a test file, asks for an upload link, uploads, records it, downloads and decrypts it.
 *   API_URL=https://familyvault-test.fly.dev TEST_ACCESS_CODE=... npm run storage-check -w @familyvault/api
 * Uses synthetic bytes only. Prints no secrets (signed links are shown without their signature).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, type Layer, type Sodium } from '@familyvault/crypto';

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };

function step(msg: string) {
  console.log(`- ${msg}`);
}
function fail(msg: string): never {
  console.error(`\nFAILED: ${msg}`);
  process.exit(1);
}
const noSignature = (url: string) => url.split('?')[0];

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) fail(`${method} ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  console.log(`Checking file storage on ${API}\n`);
  await sodiumLib.ready;
  const vc = new VaultCrypto(sodiumLib as unknown as Sodium);

  const health = await call(null, 'GET', '/health');
  step(`server is up (storage: ${health.storage ?? 'unknown'})`);

  const subject = `storage-check-${randomBytes(3).toString('hex')}`;
  const { accessToken: t } = await call(null, 'POST', '/dev/token', { subject, accessCode: process.env.TEST_ACCESS_CODE });
  step(`signed in as throwaway tester ${subject}`);

  const acc = vc.createAccountKeys(randomBytes(24).toString('base64'), FAST);
  await call(t, 'PUT', '/v1/me/keys', acc.bundle);
  const keys = new Map<Layer, Uint8Array>([1, 2, 3].map((l) => [l as Layer, vc.generateLayerKey()]));
  const vault = await call(t, 'POST', '/v1/vaults', {
    encryptedName: vc.encryptItem({ name: 'storage check' }, keys.get(1)!, { vaultId: 'vault', itemId: 'vault-name', layer: 1 }),
    ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(keys.get(l as Layer)!, vc.recipientKeys(acc.bundle)) })),
  });
  step('created a test vault');

  const fileId = randomUUID();
  const bytes = new Uint8Array(randomBytes(50_000));
  const ctx = { vaultId: vault.id, itemId: 'storage-check', layer: 2 as Layer, fileId };
  const body = JSON.stringify(vc.encryptFile(bytes, keys.get(2)!, ctx));

  const link = await call(t, 'POST', `/v1/vaults/${vault.id}/files/${fileId}/upload-link`, { layer: 2, sizeBytes: Buffer.byteLength(body) });
  if (!link.url) {
    fail(
      'the server is still storing files in the database, not the bucket.\n' +
        'It has not picked up S3_BUCKET yet: run `fly secrets list -a familyvault-test`, and if any secret says Staged, run `fly secrets deploy -a familyvault-test`.',
    );
  }
  step(`got a signed upload link to ${noSignature(link.url)}`);

  const put = await fetch(link.url, { method: 'PUT', headers: link.headers, body });
  if (!put.ok) {
    const xml = await put.text();
    const code = /<Code>([^<]+)<\/Code>/.exec(xml)?.[1] ?? '';
    const hints: Record<string, string> = {
      AccessDenied: 'the IAM user is missing s3:PutObject on family-safe-vault-dev/vaults/*, or the keys belong to another user.',
      InvalidAccessKeyId: 'AWS_ACCESS_KEY_ID on Fly is wrong.',
      SignatureDoesNotMatch: 'AWS_SECRET_ACCESS_KEY on Fly is wrong (check for a stray space).',
      PermanentRedirect: 'S3_REGION does not match the bucket region.',
      AuthorizationHeaderMalformed: 'S3_REGION does not match the bucket region.',
      NoSuchBucket: 'S3_BUCKET is misspelled.',
    };
    fail(`the bucket refused the upload (${put.status} ${code}). ${hints[code] ?? xml.slice(0, 300)}`);
  }
  step('uploaded the encrypted test file straight to the bucket');

  const ref = await call(t, 'POST', `/v1/vaults/${vault.id}/files/${fileId}/complete`, { layer: 2 });
  step(`server confirmed the upload (${ref.sizeBytes} bytes)`);

  const dl = await call(t, 'GET', `/v1/vaults/${vault.id}/files/${fileId}/download-link`);
  if (!dl.url) fail('the server gave no download link.');
  const got = await fetch(dl.url);
  if (!got.ok) fail(`the bucket refused the download (${got.status}). The IAM user may be missing s3:GetObject.`);
  const back = vc.decryptFile((await got.json()) as never, keys.get(2)!, ctx);
  if (Buffer.compare(Buffer.from(back), Buffer.from(bytes)) !== 0) fail('the downloaded file did not match.');
  step('downloaded it with a signed link and decrypted it: identical');

  console.log(`\nPASSED. Files now go to the bucket. In the S3 console you'll find the test object at vaults/${vault.id}/files/${fileId}.`);
}

main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e);
  fail(msg === 'fetch failed' ? `could not reach ${API}. Check API_URL and your internet connection.` : msg);
});
