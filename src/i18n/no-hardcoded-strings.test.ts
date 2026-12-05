// @ts-nocheck
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    if (!/\.(ts|tsx)$/.test(name) || /\.test\.(ts|tsx)$/.test(name)) return [];
    return [path];
  });
}

describe('copy lives in the catalogs', () => {
  test('app source has no Hebrew string literals', () => {
    const hits: string[] = [];
    for (const path of files(ROOT)) {
      const source = readFileSync(path, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      if (/[\u0590-\u05FF]/.test(source)) hits.push(path.replace(`${ROOT}/`, ''));
    }
    expect(hits).toEqual([]);
  });
});
