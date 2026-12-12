// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(join(__dirname, '../..', file), 'utf8');

describe('team lead 11:48: tab back behaves as in v7.7 (per-tab history deferred)', () => {
  test('the tabs use the default back behaviour, not backBehavior="history" across tabs', () => {
    expect(read('src/app/(app)/(tabs)/_layout.tsx')).not.toContain('backBehavior');
  });

  test('the other-profile back button stays in every state: history first, a direct link goes to the feed', () => {
    const screen = read('src/app/(app)/(tabs)/u/[username].tsx');
    expect(screen).toContain('testID="other-back"');
    expect(screen).toContain("if (router.canGoBack()) router.back();");
    expect(screen).toContain("else router.replace('/' as Href);");
  });
});
