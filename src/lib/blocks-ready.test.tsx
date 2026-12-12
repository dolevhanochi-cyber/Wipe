// @ts-nocheck
import fs from 'node:fs';
import path from 'node:path';
import { act, create } from 'react-test-renderer';

import { BlockDialog } from '@/components/account/BlockDialog';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const get = (catalog, key) => key.split('.').reduce((node, part) => node?.[part], catalog);

// Spec 11.31, "מפתחות קיימים" + "מפתחות חדשים".
const SPEC_KEYS = [
  'card.menu_report', 'card.menu_block', 'other.menu_report', 'other.menu_block', 'other.block_confirm_title',
  'other.block_confirm_sub', 'other.blocked_title', 'other.blocked_sub', 'other.unblock', 'settings.group_safety',
  'settings.blocked', 'blocked.title', 'blocked.empty', 'report.block_user', 'toast.blocked', 'common.cancel',
  'other.block_confirm_cta', 'blocked.also_report', 'toast.undo', 'blocked.unblock', 'blocked.unblock_confirm_title',
  'blocked.unblock_confirm_sub', 'blocked.unblock_confirm_cta', 'blocked.unblocked_toast', 'blocked.limit_title',
  'blocked.limit_sub', 'blocked.cannot_self', 'blocked.profile_unavailable_title', 'blocked.content_unavailable_title',
  'card.aria_block', 'a11y.block_dialog', 'a11y.unblock_dialog',
];

describe('59: blocking is complete and ready to enable (spec 11.31, audit row 24)', () => {
  test('the flag stays off in this build', () => {
    expect(PRODUCT_CONFIG.blockingEnabled).toBe(false);
    expect(PRODUCT_CONFIG.blockUndoSeconds).toBe(5);
    expect(PRODUCT_CONFIG.blockDailyLimit).toBe(20);
    expect(PRODUCT_CONFIG.blockBurstLimit).toBe(10);
    expect(PRODUCT_CONFIG.blockBurstWindowMinutes).toBe(10);
  });

  test('every spec key exists in Hebrew and English', () => {
    for (const catalog of [he, en]) {
      const missing = SPEC_KEYS.filter((key) => typeof get(catalog, key) !== 'string');
      expect(missing).toEqual([]);
    }
  });

  test('other profile menu: report, block, copy are all real actions, in the spec order', () => {
    const screen = read('src/app/(app)/(tabs)/u/[username].tsx');
    const report = screen.indexOf('testID="other-report"');
    const block = screen.indexOf('testID="other-block"');
    const copy = screen.indexOf('testID="other-copy"');
    expect(report).toBeGreaterThan(0);
    expect(block).toBeGreaterThan(report);
    expect(copy).toBeGreaterThan(block);
    expect(screen).toContain("t('report.title_user')");
    expect(screen).toContain('copyText(profileLink(person.username))');
    expect(screen).toContain('busy={blockBusy}');
    expect(screen).toContain('.catch((caught) => setError(blockErrorMessage(caught)))');
    // the blocked person only ever sees the generic state
    expect(screen).not.toMatch(/blocked_you|חסמו אותך/);
  });

  test('blocked list: a failed unblock says so and keeps the row', () => {
    const list = read('src/app/(app)/(tabs)/settings/blocked.tsx');
    expect(list).toMatch(/\}, \(error\) => \{\n\s+setNote\(blockErrorMessage\(error\)\);/);
  });

  test('the dialog: optional "also report" off by default, confirm passes it with the reason, cancel writes nothing', () => {
    const seen = [];
    let cancelled = 0;
    let tree;
    act(() => {
      tree = create(<BlockDialog username="ada" onCancel={() => (cancelled += 1)} onConfirm={(also, reason) => seen.push([also, reason])} />);
    });
    const find = (id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0];
    expect(find('block-also-report').props.accessibilityState.checked).toBe(false);
    act(() => find('block-confirm').props.onPress());
    act(() => find('block-also-report').props.onPress());
    // Bug 5: ticked, the reason is picked in the dialog; confirm waits for it.
    expect(find('block-confirm').props.disabled).toBe(true);
    act(() => find('block-confirm').props.onPress());
    act(() => find('block-reason-r_spam').props.onPress());
    expect(find('block-confirm').props.disabled).toBe(false);
    act(() => find('block-confirm').props.onPress());
    act(() => find('block-cancel').props.onPress());
    expect(seen.map(([also]) => also)).toEqual([false, true]);
    expect(seen[0][1]).toBeNull();
    expect([he.report.r_spam, 'report.r_spam']).toContain(seen[1][1]);
    expect(cancelled).toBe(1);
  });
});
