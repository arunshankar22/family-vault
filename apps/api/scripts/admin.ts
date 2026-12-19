/**
 * Stand-in for the staff verification tool (local or the hosted test server).
 *   API_URL=https://... TEST_ACCESS_CODE=... ADMIN_ACCESS_CODE=... npm run admin -w @familyvault/api -- list
 *   npm run admin -w @familyvault/api -- list
 *   npm run admin -w @familyvault/api -- verify <requestId>
 *   npm run admin -w @familyvault/api -- reject <requestId>
 *   npm run admin -w @familyvault/api -- proof <requestId>    (needs VERIFIER_PUBLIC_KEY and VERIFIER_PRIVATE_KEY)
 *   npm run admin -w @familyvault/api -- feedback             (tester feedback and crash reports, newest first)
 *   npm run admin -w @familyvault/api -- keygen               (makes the verification team's key pair)
 */
import { writeFileSync } from 'node:fs';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, fromBase64, utf8, type Sodium } from '@familyvault/crypto';

async function crypto(): Promise<VaultCrypto> {
  await sodiumLib.ready;
  return new VaultCrypto(sodiumLib as unknown as Sodium);
}
const API = process.env.API_URL ?? 'http://localhost:3000';

async function main() {
  const [cmd, id] = process.argv.slice(2);
  if (cmd === 'keygen') {
    const pair = (await crypto()).createServiceKeyPair();
    console.log('Server setting (public, safe to share):');
    console.log(`  VERIFIER_PUBLIC_KEY=${pair.publicKey}`);
    console.log('Keep this one private, only on the verification team computer (for example in apps/api/.env):');
    console.log(`  VERIFIER_PRIVATE_KEY=${pair.privateKey}`);
    return;
  }
  const tokenRes = await fetch(`${API}/dev/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      subject: 'staff-verifier',
      admin: true,
      accessCode: process.env.TEST_ACCESS_CODE,
      adminCode: process.env.ADMIN_ACCESS_CODE,
    }),
  });
  if (!tokenRes.ok) throw new Error(`Could not get an admin token (${tokenRes.status}). Is DEV_AUTH=true, and are TEST_ACCESS_CODE and ADMIN_ACCESS_CODE set to the server's values?`);
  const { accessToken } = (await tokenRes.json()) as { accessToken: string };
  const headers = { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' };

  if (cmd === 'list' || !cmd) {
    const res = await fetch(`${API}/v1/admin/emergency-requests`, { headers });
    const list = (await res.json()) as Array<Record<string, string>>;
    if (!list.length) return console.log('No requests waiting for a proof check.');
    for (const r of list) console.log(`${r.id}  reason=${r.reason}  created=${r.createdAt}  waitUntil=${r.waitUntil}`);
    return;
  }
  if (cmd === 'feedback') {
    const res = await fetch(`${API}/v1/admin/feedback`, { headers });
    if (!res.ok) throw new Error(`Could not read feedback (${res.status}).`);
    const list = (await res.json()) as Array<{ kind: string; message: string; screen?: string; detail?: string; app?: Record<string, string>; account?: string; createdAt: string; status?: string; note?: string; reply?: string }>;
    if (!list.length) return console.log('No feedback yet.');
    if (id === '--json') return console.log(JSON.stringify(list, null, 2));
    for (const f of list) {
      const app = f.app ? `${f.app.platform ?? '?'} ${f.app.os ?? ''} · app ${f.app.version ?? '?'}${f.app.updateId ? ` (${f.app.updateId.slice(0, 8)})` : ''}` : '';
      console.log(`\n[${f.createdAt}] ${f.kind.toUpperCase()}  tester ${f.account ?? '?'}  ${f.screen ?? ''}  ${app}`);
      console.log(`  ${f.message.replace(/\n/g, '\n  ')}`);
      if (f.detail) console.log(`  ${f.detail.split('\n').slice(0, 6).join('\n  ')}`);
      if (f.kind !== 'crash') console.log(`  status: ${f.status ?? 'received'}${f.note ? ` · note: ${f.note}` : ''}${f.reply ? `\n  tester replied: ${f.reply}` : ''}`);
    }
    return;
  }
  if ((cmd === 'verify' || cmd === 'reject') && id) {
    const res = await fetch(`${API}/v1/admin/emergency-requests/${id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: cmd === 'verify' ? 'verified' : 'rejected' }),
    });
    console.log(res.status, await res.text());
    return;
  }
  if (cmd === 'proof' && id) {
    const pub = process.env.VERIFIER_PUBLIC_KEY;
    const priv = process.env.VERIFIER_PRIVATE_KEY;
    if (!pub || !priv) throw new Error('Set VERIFIER_PUBLIC_KEY and VERIFIER_PRIVATE_KEY to open proof documents.');
    const res = await fetch(`${API}/v1/admin/emergency-requests/${id}/proof`, { headers });
    if (!res.ok) throw new Error(`No proof for that request (${res.status}).`);
    const proof = (await res.json()) as { id: string; sealedKey: string; content: { nonce: string; ciphertext: string } };
    const plain = (await crypto()).decryptProof(proof, { publicKey: pub, privateKey: priv }, proof.id);
    const doc = JSON.parse(utf8.decode(plain)) as { name: string; mime: string; data: string };
    const out = `proof-${id.slice(0, 8)}-${doc.name.replace(/[^\w.-]+/g, '_')}`;
    writeFileSync(out, fromBase64(doc.data));
    console.log(`Saved ${out} (${doc.mime}). Delete it once checked.`);
    return;
  }
  console.log('Usage: admin list | verify <requestId> | reject <requestId> | proof <requestId> | keygen');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
