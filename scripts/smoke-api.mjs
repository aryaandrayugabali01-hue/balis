import assert from 'node:assert/strict';

const base = (process.argv[2] || process.env.SMOKE_BASE_URL || '').replace(/\/$/, '');
assert.ok(base, 'Pass the deployment URL as the first argument');

const tests = [
  { name: 'GET /api/health', method: 'GET', path: '/api/health', status: 200, check: (json) => assert.equal(json.data?.database, 'connected') },
  { name: 'GET /api/audio', method: 'GET', path: '/api/audio', status: 200, check: (json) => assert.ok(json.data && typeof json.data === 'object') },
  { name: 'GET /api/auth/me unauthenticated', method: 'GET', path: '/api/auth/me', status: 401, check: (json) => assert.equal(typeof json.error, 'string') },
  { name: 'POST /api/auth/register invalid payload', method: 'POST', path: '/api/auth/register', status: 400, body: {}, check: (json) => assert.equal(typeof json.error, 'string') },
  { name: 'POST /api/auth/login without credentials', method: 'POST', path: '/api/auth/login', status: 401, body: {}, check: (json) => assert.equal(typeof json.error, 'string') },
  { name: 'GET /api/children unauthenticated', method: 'GET', path: '/api/children', status: 401, check: (json) => assert.equal(typeof json.error, 'string') },
  { name: 'GET /api/admin/summary unauthenticated', method: 'GET', path: '/api/admin/summary', status: 403, check: (json) => assert.equal(typeof json.error, 'string') },
  { name: 'GET unknown API endpoint', method: 'GET', path: '/api/__balis_smoke_unknown__', status: 404, check: (json) => assert.equal(typeof json.error, 'string') },
];

const results = [];
for (const test of tests) {
  const response = await fetch(`${base}${test.path}`, {
    method: test.method,
    headers: { Accept: 'application/json', ...(test.body ? { 'Content-Type': 'application/json' } : {}) },
    ...(test.body ? { body: JSON.stringify(test.body) } : {}),
    redirect: 'manual',
  });
  assert.match(response.headers.get('content-type') || '', /application\/json/i, `${test.name}: non-JSON response`);
  const raw = await response.text();
  let json;
  try { json = JSON.parse(raw); } catch { assert.fail(`${test.name}: malformed JSON`); }
  assert.equal(response.status, test.status, `${test.name}: unexpected HTTP status: ${raw.slice(0, 250)}`);
  test.check(json);
  const bodyText = JSON.stringify(json).toLowerCase();
  for (const marker of ['password_hash','stacktrace','authorization','br_session','secret_access_key']) {
    assert.ok(!bodyText.includes(marker), `${test.name}: sensitive marker leaked: ${marker}`);
  }
  results.push({test:test.name,status:response.status,result:'PASS'});
}
console.log(JSON.stringify({base,passed:results.length,failed:0,results},null,2));
