import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] || 'dist');

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
}

const staticDir = path.join(dist, '_expo', 'static');
const files = [];
if (fs.existsSync(staticDir)) walk(staticDir, files);
const urls = files
  .map((file) => `/${path.relative(dist, file).split(path.sep).join('/')}`)
  .filter((url) => url.startsWith('/_expo/static/'))
  .sort();

const swPath = path.join(dist, 'sw.js');
const source = fs.readFileSync(swPath, 'utf8');
const next = source.replace(/const PRECACHE = \[[\s\S]*?\];/, `const PRECACHE = ${JSON.stringify(urls)};`);
if (next === source) {
  console.error('precache: sw.js has no PRECACHE list');
  process.exit(1);
}
fs.writeFileSync(swPath, next);
console.log(`precache: ${urls.length} files under /_expo/static`);
