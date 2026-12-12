/**
 * Stand-in for the staff verification tool (local or the hosted test server).
 *   API_URL=https://... TEST_ACCESS_CODE=... ADMIN_ACCESS_CODE=... npm run admin -w @familyvault/api -- list
 *   npm run admin -w @familyvault/api -- list
 *   npm run admin -w @familyvault/api -- verify <requestId>
 *   npm run admin -w @familyvault/api -- reject <requestId>
 */
const API = process.env.API_URL ?? 'http://localhost:3000';

async function main() {
  const [cmd, id] = process.argv.slice(2);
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
  if ((cmd === 'verify' || cmd === 'reject') && id) {
    const res = await fetch(`${API}/v1/admin/emergency-requests/${id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: cmd === 'verify' ? 'verified' : 'rejected' }),
    });
    console.log(res.status, await res.text());
    return;
  }
  console.log('Usage: admin list | verify <requestId> | reject <requestId>');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
