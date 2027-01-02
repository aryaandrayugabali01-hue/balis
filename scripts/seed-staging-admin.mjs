import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';

const preview=(process.argv[2]||process.env.BALIS_PREVIEW_URL||'').replace(/\/$/,'');
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.BALIS_STAGING_D1_ID;
const runId=`${process.env.GITHUB_RUN_ID||Date.now().toString()}-${process.env.GITHUB_RUN_ATTEMPT||'1'}`;
assert.ok(preview&&accountId&&token&&databaseId,'Preview URL and staging Cloudflare credentials required');

const email=`balis-ci-${runId}@example.invalid`;
const password=`BALIS-CI-${runId}-Only!`;
const registration=await fetch(`${preview}/api/auth/register`,{
 method:'POST',
 headers:{'Content-Type':'application/json',Accept:'application/json'},
 body:JSON.stringify({email,password,displayName:'BALIS CI Test',parentConsent:true}),
});
assert.equal(registration.status,201,`Staging admin fixture registration failed: HTTP ${registration.status}`);
if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,`email=${email}\npassword=${password}\n`);

const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,{
 method:'POST',
 headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
 body:JSON.stringify({sql:'UPDATE users SET role = ? WHERE email = ?',params:['admin',email]}),
});
assert.ok(response.ok,`Staging role update failed: HTTP ${response.status}`);
const payload=await response.json();
assert.ok(payload.success&&payload.result?.[0]?.success,'Staging role update was not successful');
assert.equal(payload.result?.[0]?.meta?.changes,1,'Expected exactly one staging-only account to be promoted');
console.log(`Created isolated staging admin fixture: ${email}`);
