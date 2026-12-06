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

const bundle = (await Promise.all(scripts.map(async (file) => readFile(file, 'utf8')))).join('\n');

const tabMarks = {
  home: 'M3.5 10.5 12 3.5l8.5 7V20',
  discover: 'M15.6 8.4l-2.1 5.1',
  stars: 'M12 3.2l2.7 5.5 6 .9',
  profile: 'M3.3 7.4V17.4C3.3 19.2',
};

const bundledWebps = [
  'notifications-off',
  'notifications-on',
  'demo-sea',
  'demo-peak',
  'demo-cup',
  'demo-leaf',
  'demo-lamp',
];

const allWebpUrls = new Set();
const anyWebp = /(?:\/|\.\/)?assets\/[^"'\\\s)]+\.webp/g;
for (const match of bundle.matchAll(anyWebp)) allWebpUrls.add(match[0]);

for (const [name, mark] of Object.entries(tabMarks)) {
  if (!bundle.includes(mark)) {
    console.error(`verify:export: tab icon ${name} is missing from the bundle`);
    failed += 1;
  } else {
    console.log(`ok tab ${name}`);
  }
}

if (bundle.includes('notifications-poop') || /@[23]x\.(?:png|webp)/.test(bundle)) {
  console.error('verify:export: unapproved or multi-scale image shipped');
  failed += 1;
}

for (const name of bundledWebps) {
  const urlsForName = [...allWebpUrls].filter((url) => {
    const base = url.split('/').pop() ?? '';
    return base.startsWith(`${name}.`) && !base.includes('@');
  });
  if (urlsForName.length !== 1) {
    console.error(`verify:export: ${name}.webp must appear once, found ${urlsForName.length}`);
    failed += 1;
    continue;
  }
  const relative = urlsForName[0].replace(/^\.?\//, '');
  try {
    const bytes = await readFile(path.join(dist, relative));
    if (!isWebp(bytes)) {
      console.error(`verify:export: ${name} is not a WebP`);
      failed += 1;
    } else {
      console.log(`ok ${name} ${bytes.length}`);
    }
  } catch {
    console.error(`verify:export: missing WebP for ${name} (${urlsForName[0]})`);
    failed += 1;
  }
}

const scaled = files.filter((file) => {
  const relative = path.relative(dist, file);
  // Expo Router ships its own navigation glyphs at @2x/@3x. App assets must not.
  return (
    !relative.includes(`${path.sep}node_modules${path.sep}`) &&
    /@[23]x\.(?:png|webp|jpe?g|gif)$/i.test(path.basename(file))
  );
});
if (scaled.length > 0) {
  console.error(
    `verify:export: multi-scale file in dist: ${scaled
      .map((file) => path.relative(dist, file))
      .join(', ')}`,
  );
  failed += 1;
} else {
  console.log('ok no app @2x/@3x files in dist');
}

if (failed > 0) process.exit(1);
console.log(
  `verify:export: all ${FACES.length} overlay faces, the tab icons, both notification images, and the demo cards are in the bundle`,
);
