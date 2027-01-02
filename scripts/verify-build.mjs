import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist/client');
const indexPath = path.join(root, 'index.html');
const workerPath = path.join(root, '_worker.js');
const assetsPath = path.join(root, 'assets');

assert.ok(existsSync(indexPath), 'dist/client/index.html is missing');
assert.ok(existsSync(workerPath), 'dist/client/_worker.js is missing');
assert.ok(statSync(workerPath).size > 0, 'Pages Worker artifact is empty');
const ignorePath = path.join(root, '.assetsignore');
assert.ok(existsSync(ignorePath), 'Pages .assetsignore is missing');
assert.match(readFileSync(ignorePath, 'utf8'), /(?:^|\n)_worker\.js(?:\n|$)/, 'Pages .assetsignore must exclude _worker.js from static assets');
assert.ok(existsSync(assetsPath), 'dist/client/assets is missing');

const html = readFileSync(indexPath, 'utf8');
const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
  .map((match) => match[1])
  .filter((url) => url.startsWith('/assets/'));

assert.ok(references.some((url) => url.endsWith('.js')), 'No JS bundle referenced by index.html');
assert.ok(references.some((url) => url.endsWith('.css')), 'No CSS bundle referenced by index.html');

for (const reference of references) {
  const relative = decodeURIComponent(reference.split('?')[0]).replace(/^\//, '');
  const fullPath = path.join(root, relative);
  assert.ok(existsSync(fullPath), `Missing referenced asset: ${reference}`);
  if (/\.(?:js|css)$/i.test(fullPath)) {
    assert.ok(existsSync(`${fullPath}.gz`), `Missing compressed asset: ${reference}.gz`);
  }
}
const builtAssets = readdirSync(assetsPath).filter((name) => /\.(?:js|css)$/i.test(name));
assert.ok(builtAssets.length > 0, 'No JS/CSS build assets found');
console.log(JSON.stringify({status:'PASS',workerBytes:statSync(workerPath).size,discoveredAssets:references},null,2));
