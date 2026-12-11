// @ts-nocheck
import fs from 'node:fs';
import path from 'node:path';
import { act, create } from 'react-test-renderer';

import { StageIcon } from '@/components/feed/StageIcon';
import { colors } from '@/constants/colors';

const root = path.join(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const icon = read('src/components/feed/StageIcon.tsx');

function attrs(svg: string, name: string): string[] {
  return [...svg.matchAll(new RegExp(`\\b${name}="([^"]+)"`, 'g'))].map((m) => m[1]);
}

describe('decision 12: the stage badge is the drawn Wipe icon (audit row 28)', () => {
  test.each(['new', 'silver', 'gold', 'star'])('%s matches assets/brand/svg/badge-%s.svg', (stage) => {
    const svg = read(`assets/brand/svg/badge-${stage}.svg`);
    for (const value of [
      ...attrs(svg, 'points'),
      ...attrs(svg, 'stop-color'),
      ...attrs(svg, 'fill').filter((v) => !v.startsWith('url(')),
      ...attrs(svg, 'stroke'),
      ...attrs(svg, 'viewBox'),
    ]) {
      expect(icon).toContain(`"${value}"`);
    }
  });

  test('every stage renders an icon', () => {
    for (const stage of ['new', 'silver', 'gold', 'star']) {
      let tree;
      act(() => {
        tree = create(<StageIcon stage={stage} testID={`i-${stage}`} />);
      });
      expect(tree.root.findAll((node) => node.props.testID === `i-${stage}`).length).toBeGreaterThan(0);
    }
  });

  test('the card pill shows the icon for silver, gold and star, keeps the label, and names the stage', () => {
    const card = read('src/components/feed/PhotoCard.tsx');
    expect(card).toContain('<StageIcon stage={stage} size={18}');
    expect(card).toContain("accessibilityLabel={t('a11y.stage', { s: label })}");
    expect(card).toContain('const label = stageBadge(stage);');
    // the new badge is itself badge-new.svg: cream fill, ink outline
    expect(colors.stage.fresh).toBe('#F7F2E8');
    expect(colors.ink).toBe('#1E1A12');
  });

  test('ink label on the cream badge passes 4.5:1', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (lum(colors.stage.fresh) + 0.05) / (lum(colors.ink) + 0.05);
    expect(ratio).toBeGreaterThan(4.5);
  });
});
