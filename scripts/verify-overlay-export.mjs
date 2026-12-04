import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

const FACES = [
  'like-1-mild',
  'like-2-medium',
  'like-3-full',
  'unlike-1-mild',
  'unlike-2-medium',
  'unlike-3-full',
];

function isWebp(bytes) {
  return (
    bytes.length > 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  );
}

const files = await walk(dist);
const scripts = files.filter((file) => file.endsWith('.js') || file.endsWith('.html'));
const urls = new Set();
const pattern = /(?:\/|\.\/)?assets\/[^"'\\\s)]*(?:like|unlike)-[123][^"'\\\s)]*\.webp/g;

for (const file of scripts) {
  const text = await readFile(file, 'utf8');
  for (const match of text.matchAll(pattern)) urls.add(match[0]);
}

const byFace = new Map(FACES.map((face) => [face, []]));
let failed = 0;

for (const url of urls) {
  const base = url.split('/').pop() ?? '';
  const face = FACES.find((name) => base.startsWith(`${name}.`) || base.startsWith(`${name}@`));
  if (!face) {
    console.error(`verify:export: unexpected overlay URL ${url}`);
    failed += 1;
    continue;
  }
  byFace.get(face).push(url);
}

if (urls.size !== FACES.length) {
  console.error(
    `verify:export: expected exactly ${FACES.length} overlay faces, found ${urls.size}`,
  );
  failed += 1;
}

for (const face of FACES) {
  const matches = byFace.get(face);
  if (matches.length !== 1) {
    console.error(`verify:export: ${face} must appear once, found ${matches.length}`);
    failed += 1;
  }
}

for (const url of [...urls].sort()) {
  const relative = url.replace(/^\.?\//, '');
  const file = path.join(dist, relative);
  try {
    const bytes = await readFile(file);
    if (!isWebp(bytes)) {
      console.error(`verify:export: ${url} is not a WebP (${bytes.length} bytes)`);
      failed += 1;
    } else {
      console.log(`ok ${url} ${bytes.length}`);
    }
  } catch {
    console.error(`verify:export: missing ${url}`);
    failed += 1;
  }
}

if (failed > 0) process.exit(1);
console.log(`verify:export: all ${FACES.length} overlay faces exist in dist`);
