// @ts-nocheck
import { readFileSync } from 'fs';
import { join } from 'path';
import { act, create } from 'react-test-renderer';

import { IosInstallHint } from '@/components/IosInstallHint';
import { t } from '@/i18n';
import { INSTALL_CARD_KEY, resetOnboardingForTests, seen } from '@/lib/onboarding';

const has = (tree, id) => tree.root.findAll((node) => node.props.testID === id).length > 0;

describe('F34: install hint after sign-in', () => {
  beforeEach(() => resetOnboardingForTests());

  test('the profile card shows once and closes for good', () => {
    let tree;
    act(() => {
      tree = create(<IosInstallHint card visible />);
    });
    expect(JSON.stringify(tree.toJSON())).toContain(t('err.ios_install'));
    act(() => tree.root.findAll((node) => node.props.testID === 'install-card-close' && node.props.onPress)[0].props.onPress());
    expect(has(tree, 'install-card')).toBe(false);
    expect(seen(INSTALL_CARD_KEY)).toBe(true);
    act(() => {
      tree = create(<IosInstallHint card visible />);
    });
    expect(tree.toJSON()).toBeNull();
  });

  test('larger text in the text colour, and placed on the own profile', () => {
    const hint = readFileSync(join(__dirname, 'IosInstallHint.tsx'), 'utf8');
    expect(hint).toMatch(/fontSize: 14,\s*lineHeight: 21,\s*color: colors\.text/);
    expect(readFileSync(join(__dirname, '..', 'app/(app)/(tabs)/profile.tsx'), 'utf8')).toContain('<IosInstallHint card />');
  });
});
