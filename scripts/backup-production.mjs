import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.BALIS_PRODUCTION_D1_ID;
assert.ok(accountId && token && databaseId, 'Production backup credentials and D1 ID are required');

async function exportRequest(body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/export`, {
    method:'POST',
    headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify(body),
  });
  const payload = await response.json();
  assert.ok(response.ok && payload.success, `D1 export API failed: HTTP ${response.status}`);
  return payload.result;
}

let result = await exportRequest({output_format:'polling',dump_options:{compatibility:'d1'}});
assert.ok(result.at_bookmark, 'D1 export did not return a bookmark');
for (let attempt=0; result.status!=='complete' && attempt<30; attempt+=1) {
  await new Promise((resolve)=>setTimeout(resolve,2000));
  result = await exportRequest({
    output_format:'polling',
    current_bookmark:result.at_bookmark,
    dump_options:{compatibility:'d1'},
  });
}
assert.equal(result.status,'complete','D1 production export did not complete');
assert.ok(result.result?.signed_url,'Completed export has no download URL');

const tempFile = path.join(os.tmpdir(),`balis-production-${Date.now()}.sql`);
try {
  const download = await fetch(result.result.signed_url);
  assert.ok(download.ok,`Production SQL backup download failed: HTTP ${download.status}`);
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.ok(bytes.length>1000,'Backup export is unexpectedly small');
  const sql = bytes.toString('utf8');
  assert.match(sql,/CREATE TABLE/i,'Backup does not contain table schema');
  assert.match(sql,/users/i,'Backup does not include users table');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  writeFileSync(tempFile,bytes);
  if(process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT,`bookmark=${result.at_bookmark}\nsha256=${sha256}\nbytes=${bytes.length}\nfilename=${result.result.filename}\n`);
  }
  console.log(JSON.stringify({status:'PASS',filename:result.result.filename,bytes:bytes.length,sha256,bookmark:result.at_bookmark},null,2));
} finally {
  try { unlinkSync(tempFile); } catch {}
}
