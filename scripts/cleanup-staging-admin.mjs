import assert from 'node:assert/strict';

const email = process.env.BALIS_TEST_ADMIN_EMAIL;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.BALIS_STAGING_D1_ID;
if (!email) { console.log('No staging fixture email provided; nothing to clean up.'); process.exit(0); }
assert.ok(accountId && token && databaseId, 'Staging cleanup credentials are required');

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ sql: 'DELETE FROM users WHERE email = ?', params: [email] }),
});
const payload = await response.json();
assert.ok(response.ok && payload.success && payload.result?.[0]?.success, 'Could not delete the staging-only Admin fixture');
const changes = payload.result?.[0]?.meta?.changes || 0;
assert.ok(changes <= 1, 'Cleanup affected more than one staging account');
console.log(JSON.stringify({ status: 'PASS', stagingFixtureRemoved: changes === 1 }, null, 2));
