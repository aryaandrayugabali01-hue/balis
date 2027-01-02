import { accessSync, copyFileSync, constants, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const workerFile = 'dist/worker/index.js';
const pagesWorkerFile = 'dist/client/_worker.js';

accessSync(workerFile, constants.R_OK);
copyFileSync(workerFile, pagesWorkerFile);
writeFileSync('dist/client/.assetsignore', '_worker.js\n');

const assetsDirectory = 'dist/client/assets';
for (const file of readdirSync(assetsDirectory)) {
  if (!/\.(js|css)$/.test(file)) continue;
  const source = readFileSync(assetsDirectory + '/' + file);
  const compressed = gzipSync(source, { level: 9 });
  writeFileSync(assetsDirectory + '/' + file + '.gz', compressed);
  console.log('Gzipped ' + file + ': ' + source.length + ' -> ' + compressed.length + ' bytes');
}
console.log('Prepared Cloudflare Pages advanced-mode Worker: ' + pagesWorkerFile);
