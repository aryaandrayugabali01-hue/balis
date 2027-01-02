import assert from 'node:assert/strict';

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.BALIS_PRODUCTION_D1_ID;
assert.ok(accountId&&token&&databaseId,'Production D1 baseline requires Cloudflare credentials and database ID');

async function query(sql,params=[]) {
  const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,{
    method:'POST',
    headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify({sql,params}),
  });
  const payload=await response.json();
  assert.ok(response.ok&&payload.success&&payload.result?.[0]?.success!==false,`Production baseline SQL failed: ${sql.slice(0,100)}`);
  return payload.result?.[0];
}
const ledger=await query("SELECT name FROM sqlite_master WHERE type='table' AND name='d1_migrations'");
if(!ledger.results?.length) {
  await query(`CREATE TABLE IF NOT EXISTS d1_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`);
}
const existing=await query('SELECT name FROM d1_migrations ORDER BY id');
const names=(existing.results||[]).map((row)=>row.name);
if(names.some((name)=>name!=='0001_init.sql')) {
  throw new Error(`Unexpected production migration ledger; refusing adoption: ${names.join(', ')}`);
}
if(!names.includes('0001_init.sql')) {
  await query('INSERT OR IGNORE INTO d1_migrations (name) VALUES (?)',['0001_init.sql']);
}
const final=await query('SELECT name FROM d1_migrations ORDER BY id');
assert.ok(final.results?.some((row)=>row.name==='0001_init.sql'),'Baseline marker was not saved');
console.log(JSON.stringify({status:'PASS',databaseId,baseline:'0001_init.sql',applicationRowsChanged:false,ledger:final.results.map((row)=>row.name)},null,2));
