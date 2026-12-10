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

  test('every density file is byte-identical to the design package', () => {
    // sha256 of design-v6/feed-buttons/vote-icons-final/ as delivered on 5.12.2026 (decision 60).
    const expected = {
      'vote-up.png': 'd58e1ff57d6a97baf3197f4553653d5db89b059d002182bb4b61f983d89c17dc',
      'vote-up@1x.png': 'a7eb838f4c1cf998a6fe40b025494831af7d2326c6c0ac38202b3cd3687bf77e',
      'vote-up@2x.png': 'a2aa46f360677ce627251633bdd273b422ce9ddda9b81646b429bac78ccfe3ec',
      'vote-up@3x.png': 'a0fbcf4727a324166f0cef910a4226df82f06012c6cbbb4b42cce37dbd07944e',
      'vote-up-24.png': '60e412d6c268a3bf6feb4389cd539a851901b8ea67eb492772cab9a7f545c72a',
      'vote-up-32.png': '2fa5c110bfe98e7ced22ea65ecb64afee19e12bd7cdacc550072b9f67dbc2555',
      'vote-down.png': '039ed1c1db561a91114259d745ec905012e9bcba91d691ffada9b6c49e406b96',
      'vote-down@1x.png': 'db528893067a52a39122d433ed360639c8904c33076194c7d8adf65f1f707efc',
      'vote-down@2x.png': '0ca93e10de392718990093dbd18f0b53ed091a3c684ee544fdc027b627dcc319',
      'vote-down@3x.png': '5cd3bec94725e9ed79282789d6484959969d5f86942d69ac7fec161bdb791df4',
      'vote-down-24.png': 'cd76aa3b1a879c67cec6c89f3ad9f00cbae90dec6475c4e4d951199d77811c51',
      'vote-down-32.png': '4f5549b078288b34d9ac2d5e1c13b98b71a9158ac6a9bbb67bf52bd8283dc115',
    };
    for (const [file, hash] of Object.entries(expected)) {
      expect([file, sha(join(root, 'assets/brand/vote-icons-final', file))]).toEqual([file, hash]);
    }
  });
});
