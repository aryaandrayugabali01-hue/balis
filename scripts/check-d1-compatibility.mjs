import assert from 'node:assert/strict';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const productionId = process.env.BALIS_PRODUCTION_D1_ID;
const stagingId = process.env.BALIS_STAGING_D1_ID;
assert.ok(accountId && token && productionId && stagingId,'Production and staging D1 identifiers are required');

async function query(databaseId,sql,params=[]) {
  const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,{
    method:'POST',
    headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify({sql,params}),
  });
  const payload=await response.json();
  assert.ok(response.ok&&payload.success,`D1 query failed for ${databaseId}`);
  return payload.result?.[0]?.results||[];
}
const statement=`SELECT type,name,tbl_name,sql
FROM sqlite_master
WHERE type IN ('table','index') AND sql IS NOT NULL
  AND name NOT LIKE 'sqlite_%'
  AND name NOT IN ('_cf_KV','d1_migrations')
ORDER BY type,name`;
const [production,staging]=await Promise.all([
 query(productionId,statement),
 query(stagingId,statement),
]);
const normalize=(rows)=>rows.map((row)=>({
 type:row.type,name:row.name,table:row.tbl_name,
 sql:String(row.sql).replace(/["`]/g,'').replace(/\s+/g,'').replace(/;$/,'').toLowerCase(),
}));
const expected=new Map(normalize(staging).map((row)=>[`${row.type}:${row.name}`,row]));
const actual=new Map(normalize(production).map((row)=>[`${row.type}:${row.name}`,row]));
const missing=[...expected.keys()].filter((key)=>!actual.has(key));
const extra=[...actual.keys()].filter((key)=>!expected.has(key));
const changed=[...expected.keys()].filter((key)=>actual.has(key)&&expected.get(key).sql!==actual.get(key).sql);
assert.deepEqual({missing,extra,changed},{missing:[],extra:[],changed:[]},'Production schema is not compatible with migrated staging');
const versions=await query(stagingId,'SELECT name FROM d1_migrations ORDER BY id');
assert.ok(versions.some((row)=>row.name==='0001_init.sql'),'Staging migration 0001 is missing');
assert.ok(versions.some((row)=>row.name==='0002_static_assets.sql'),'Staging migration 0002 is missing');
console.log(JSON.stringify({status:'PASS',comparedObjects:actual.size,productionId,stagingId,productionHasLedger:(await query(productionId,"SELECT name FROM sqlite_master WHERE type='table' AND name='d1_migrations'")).length>0},null,2));
