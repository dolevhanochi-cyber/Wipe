// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colors } from '@/constants/colors';

describe('user blocks', () => {
  test('the server cases in section 11.31 pass in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/blocks.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('BLOCKS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the card menu, confirm dialog, and settings row use the spec keys', () => {
    const root = join(__dirname, '..');
    const card = readFileSync(join(root, 'components/feed/PhotoCard.tsx'), 'utf8');
    const dialog = readFileSync(join(root, 'components/account/BlockDialog.tsx'), 'utf8');
    const settings = readFileSync(join(root, 'app/(app)/(tabs)/settings/index.tsx'), 'utf8');
    const home = readFileSync(join(root, 'app/(app)/(tabs)/index.tsx'), 'utf8');
    expect(card).toContain("t('card.menu_block')");
    expect(card).toContain("t('card.menu_report')");
    expect(card).toContain('canReport');
    expect(dialog).toContain("t('other.block_confirm_title'");
    expect(dialog).toContain("t('other.block_confirm_cta')");
    expect(dialog).toContain("t('blocked.also_report')");
    expect(dialog).toContain("t('common.cancel')");
    // Theme B (decision 66): the block button is danger_fill with on_danger text.
    expect(dialog).toContain('colors.dangerFill');
    expect(colors.dangerFill).toBe('#B3261E');
    expect(dialog).toContain('useState(false)');
    expect(home).toContain("t('toast.blocked'");
    expect(home).toContain("t('toast.undo')");
    expect(home).toContain('blockUndoSeconds');
    expect(home.indexOf('testID="block-toast"')).toBeGreaterThan(home.indexOf('</ScrollView>'));
    expect(home).toContain('bottom: tabToastBottom(insets.bottom, Platform.OS) as number');
    const blockedAt = settings.indexOf('testID="open-blocked"');
    expect(blockedAt).toBeGreaterThan(-1);
    expect(settings.slice(blockedAt - 500, blockedAt)).toContain('blockingEnabled');
    expect(settings.slice(blockedAt - 500, blockedAt)).not.toContain('placeholderSettingsEnabled');
    const cardBlock = card.indexOf('testID={`card-block-${photo.id}`}');
    expect(card.slice(cardBlock - 250, cardBlock)).toContain('blockingEnabled');
    const profile = readFileSync(join(root, 'app/(app)/(tabs)/u/[username].tsx'), 'utf8');
    expect(profile.indexOf('testID="other-menu"')).toBeGreaterThan(-1);
    expect(profile.slice(profile.indexOf('testID="other-menu"') - 200, profile.indexOf('testID="other-menu"'))).toContain(
      'blockingEnabled',
    );
    const confirm = profile.slice(profile.indexOf('onConfirm={(alsoReport, reason)'));
    expect(profile.indexOf('onConfirm={(alsoReport, reason)')).toBeGreaterThan(-1);
    expect(confirm.indexOf('captureOwnerPhotoId(ownerId)')).toBeGreaterThan(-1);
    expect(confirm.indexOf('captureOwnerPhotoId(ownerId)')).toBeLessThan(confirm.indexOf('await blockUser'));
    expect(profile).toContain('fallbackPhotoId: reportPhotoId');
    expect(profile).not.toContain('fileReportOnOwnersPhoto');
    expect(readFileSync(join(root, 'app/(app)/admin.tsx'), 'utf8')).not.toContain("from('blocks')");
    const reportBlock = readFileSync(
      join(root, '../supabase/migrations/20261205210000_report_owner_block.sql'),
      'utf8',
    );
    expect(reportBlock).toContain('blocker_id = photo.owner_id');
    expect(reportBlock).toContain("then 'dismissed' else 'open'");
    expect(reportBlock).not.toContain('return null');
    expect(reportBlock).not.toContain("raise exception 'report_blocked'");
    expect(reportBlock).not.toContain('is_blocked_pair');
  });
});
