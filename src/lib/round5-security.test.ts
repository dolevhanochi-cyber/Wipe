// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCT_CONFIG } from './product-config';
import { turnstileEnabled, turnstileSiteKey } from './turnstile';

const root = join(__dirname, '../..');

function sql(path: string): string {
  return readFileSync(join(root, path), 'utf8');
}

describe('round 5 migrations', () => {
  test('insert triggers read product config through the definer helper', () => {
    for (const path of [
      'supabase/migrations/20261205101200_product_config.sql',
      'supabase/migrations/20261205110000_open_beta_account.sql',
      'supabase/migrations/20261205140000_upload_limits.sql',
      'supabase/rollback/20261205110000_open_beta_account.down.sql',
      'supabase/rollback/20261205140000_upload_limits.down.sql',
    ]) {
      expect(sql(path)).toContain('from public.product_rules()');
      expect(sql(path)).not.toContain('into product from public.product_config');
    }
  });

  test('anon policies use viewer_is_admin, and hide uses photo_private', () => {
    const hide = sql('supabase/migrations/20261205120000_report_autohide.sql');
    expect(hide).toContain('public.viewer_is_admin()');
    expect(hide).not.toContain('or public.is_admin()');
    expect(hide).toContain('from public.photo_private');
    expect(hide).toContain('update public.photo_private');
    expect(hide).toContain("status = 'reviewed'");
    const deletion = sql('supabase/migrations/20261205130000_account_deletion.sql');
    expect(deletion).toContain('public.viewer_is_admin()');
    expect(deletion).not.toContain('public.is_admin()');
  });

  test('the weekly board and votes skip hidden photos, and uploads lock', () => {
    const board = sql('supabase/migrations/20261205150000_public_board.sql');
    expect(board).toContain('item.hidden_at is null');
    expect(board).toContain('deletion_requested_at is not null');
    expect(board).toContain('photo_hidden is not null');
    const uploads = sql('supabase/migrations/20261205140000_upload_limits.sql');
    expect(uploads).toContain('pg_advisory_xact_lock');
    expect(uploads).toContain('owner_uploads_since');
  });

  test('email confirmation is caller-only, and reports have a quota', () => {
    const account = sql('supabase/migrations/20261205110000_open_beta_account.sql');
    expect(account).toContain('id = (select auth.uid())');
    expect(account).toContain('profile_field_locked');
    const reports = sql('supabase/migrations/20261205160000_report_limits.sql');
    expect(reports).toContain('report_daily_quota');
    expect(reports).toContain('report_min_account_age_hours');
    expect(reports).toContain('email_unverified');
    expect(reports).toContain('revoke all on function public.email_confirmed(uuid)');
    expect(reports).toContain('default true');
  });
});

describe('security extras', () => {
  test('Turnstile stays off until a public site key is set', () => {
    expect(turnstileSiteKey()).toBeNull();
    expect(turnstileEnabled()).toBe(false);
  });

  test('the privacy page is off, redirects, and the settings link stays hidden', () => {
    expect(PRODUCT_CONFIG.privacyPageEnabled).toBe(false);
    expect(PRODUCT_CONFIG.pushNotificationsEnabled).toBe(false);
    const privacy = readFileSync(join(root, 'src/app/privacy.tsx'), 'utf8');
    const settings = readFileSync(join(root, 'src/app/(app)/(tabs)/settings/index.tsx'), 'utf8');
    expect(privacy).toContain('privacyPageCanShow(PRODUCT_CONFIG.privacyPageEnabled, PRODUCT_CONFIG.contactEmail)');
    expect(privacy).toContain('return <Redirect');
    const linkAt = settings.indexOf('testID="open-privacy"');
    const flagAt = settings.lastIndexOf('PRODUCT_CONFIG.privacyPageEnabled', linkAt);
    expect(flagAt).toBeGreaterThan(-1);
    expect(settings.slice(flagAt, linkAt)).toContain('?');
    const he = readFileSync(join(root, 'src/content/privacy-beta-he.md'), 'utf8');
    const en = readFileSync(join(root, 'src/content/privacy-beta-en.md'), 'utf8');
    expect(he).toContain('{contact_email}');
    expect(en).toContain('{contact_email}');
    expect(he.split('\n')[1]).not.toContain('\u05d8\u05d9\u05d5\u05d8\u05d4');
    expect(en.split('\n')[1].toLowerCase()).not.toContain('draft');
    expect(he + en).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  });

  test('the worker redirects http and sets the security headers', () => {
    const worker = readFileSync(join(root, 'worker/index.js'), 'utf8');
    const wrangler = readFileSync(join(root, 'wrangler.jsonc'), 'utf8');
    expect(worker).toContain("frame-ancestors 'none'");
    expect(worker).toContain('Strict-Transport-Security');
    expect(worker).toContain('nosniff');
    expect(worker).toContain('strict-origin-when-cross-origin');
    expect(worker).toContain("url.protocol !== 'http:'");
    const headerLine = readFileSync(join(root, 'public/_headers'), 'utf8')
      .split('\n')
      .find((line) => line.includes('Content-Security-Policy:'));
    const headerCsp = headerLine.split('Content-Security-Policy:')[1].trim();
    const workerPolicy = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { contentSecurityPolicy } from './worker/index.js'; process.stdout.write(contentSecurityPolicy());",
      ],
      { cwd: root, encoding: 'utf8' },
    );
    expect(workerPolicy).toBe(headerCsp);
    function directive(policy, name) {
      return (
        policy
          .split(';')
          .map((part) => part.trim())
          .find((part) => part === name || part.startsWith(`${name} `)) ?? ''
      );
    }
    expect(directive(headerCsp, 'connect-src')).toContain('blob:');
    for (const name of ['script-src', 'worker-src', 'default-src']) {
      const part = directive(headerCsp, name);
      expect(part).not.toContain('blob:');
      expect(part).not.toContain('data:');
    }
    expect(worker).toContain('zzrmqcyciiucdwgyehfn.supabase.co');
    expect(worker).not.toContain('*.supabase.co');
    expect(worker).not.toContain('unsafe-eval');
    expect(worker).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(wrangler).toContain('"run_worker_first": true');
    expect(wrangler).toContain('"binding": "ASSETS"');
    expect(wrangler).toContain('"not_found_handling": "single-page-application"');
    const avatar = readFileSync(
      join(root, 'supabase/migrations/20261205170000_avatar_ref.sql'),
      'utf8',
    );
    expect(avatar).toContain('zzrmqcyciiucdwgyehfn');
    expect(avatar).not.toContain('[a-z0-9]+\\.supabase');
    const strip = [
      readFileSync(join(root, 'supabase/functions/strip-photo-exif/index.ts'), 'utf8'),
      readFileSync(join(root, 'supabase/functions/strip-photo-exif/strip-bytes.ts'), 'utf8'),
    ].join('\n');
    expect(strip).toContain("request.method === 'OPTIONS'");
    expect(strip).toContain("path.includes('..')");
    expect(strip).toContain('wipe.dlvhawk.workers.dev');
  });
});
