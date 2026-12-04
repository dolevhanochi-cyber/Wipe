import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const root = resolve(import.meta.dirname, '..');
const svg = readFileSync(resolve(root, 'assets/logo/roll.svg'), 'utf8').trim();

const ts = `// Generated from assets/logo/roll.svg by scripts/generate-icons.mjs.
// Replace the SVG (placeholder for Dolev's sketch), then run \`npm run icons\`.
export const rollSvg = ${JSON.stringify(svg)};
`;

writeFileSync(resolve(root, 'src/components/logo/rollSvg.ts'), ts);

function render(size, file) {
  mkdirSync(dirname(file), { recursive: true });
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    background: '#ffffff',
  });
  writeFileSync(file, resvg.render().asPng());
}

const outputs = [
  [1024, 'assets/images/icon.png'],
  [1024, 'assets/images/splash-icon.png'],
  [1024, 'assets/images/android-icon-foreground.png'],
  [48, 'assets/images/favicon.png'],
  [192, 'public/icon-192.png'],
  [512, 'public/icon-512.png'],
  [180, 'public/apple-touch-icon.png'],
];

for (const [size, file] of outputs) {
  render(size, resolve(root, file));
}
