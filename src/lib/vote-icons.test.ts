// @ts-nocheck
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

function sha(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('final vote icons', () => {
  test('the committed masters match the chosen pair', () => {
    expect(sha(join(root, 'assets/brand/buttons/vote-up.png'))).toBe(
      'd58e1ff57d6a97baf3197f4553653d5db89b059d002182bb4b61f983d89c17dc',
    );
    expect(sha(join(root, 'assets/brand/buttons/vote-down.png'))).toBe(
      '039ed1c1db561a91114259d745ec905012e9bcba91d691ffada9b6c49e406b96',
    );
    expect(sha(join(root, 'assets/brand/vote-icons-final/vote-up.png'))).toBe(
      'd58e1ff57d6a97baf3197f4553653d5db89b059d002182bb4b61f983d89c17dc',
    );
    expect(sha(join(root, 'assets/brand/vote-icons-final/vote-down.png'))).toBe(
      '039ed1c1db561a91114259d745ec905012e9bcba91d691ffada9b6c49e406b96',
    );
  });
});
