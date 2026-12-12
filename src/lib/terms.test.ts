// @ts-nocheck
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { signUpUserData } from '@/lib/auth-actions';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { agreeParts, TERMS_VERSION, termsConsentCanShow, termsMetadata } from '@/lib/terms';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('A4: terms consent at sign-up (spec 11.23, audit row 27)', () => {
  test('ships off, with no links, so nothing shows', () => {
    expect(PRODUCT_CONFIG.termsConsentEnabled).toBe(false);
    expect(PRODUCT_CONFIG.termsUrl).toBe('');
    expect(PRODUCT_CONFIG.rulesUrl).toBe('');
    expect(termsConsentCanShow()).toBe(false);
    expect(termsConsentCanShow(true, '', 'https://x/rules')).toBe(false);
    expect(termsConsentCanShow(true, 'https://x/terms', 'https://x/rules')).toBe(true);
  });

  test('the version is sent only when the box was shown and ticked', () => {
    expect(termsMetadata(true, false)).toEqual({});
    expect(termsMetadata(false, true)).toEqual({});
    expect(termsMetadata(true, true)).toEqual({ terms_version: TERMS_VERSION });
    expect(TERMS_VERSION).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}[a-z0-9-]*$/);
    expect(signUpUserData({ username: 'ada' })).not.toHaveProperty('terms_version');
  });

  test('age.agree splits into the three links in order, in both languages', () => {
    for (const catalog of [he, en]) {
      const parts = agreeParts(catalog.age.agree);
      expect(parts.filter((p) => p.link).map((p) => p.link)).toEqual(['terms', 'rules', 'privacy']);
      expect(parts.map((p) => p.text).join('')).not.toContain('<u>');
    }
  });

  test('sign-up: box before the button, button disabled until ticked, server refuses without it', () => {
    const screen = read('src/app/sign-up.tsx');
    expect(screen).toContain('{termsShown ? <TermsConsent');
    expect(screen).toContain('disabled={termsShown && !termsAccepted}');
    expect(read('src/lib/auth-actions.ts')).toContain("if (termsConsentCanShow() && input.termsAccepted !== true) return { ok: false, message: t('err.check_fields') };");
  });

  test('the drafts are versioned in legal/ and never bundled', () => {
    for (const file of ['terms-he.md', 'terms-en.md', 'community-rules-he.md', 'community-rules-en.md']) {
      expect(fs.existsSync(path.join(root, 'legal', file))).toBe(true);
    }
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const importers = walk(path.join(root, 'src')).filter((file) => /(from|require\()\s*'[^']*legal\//.test(fs.readFileSync(file, 'utf8')));
    expect(importers).toEqual([]);
  });

  test('L-36: the client version is on the server allow-list seeded by the migration', () => {
    const sql = read('supabase/migrations/20261217140000_terms_consent.sql');
    expect(sql).toContain(`insert into private.terms_versions (version) values ('${TERMS_VERSION}')`);
    expect(sql).toMatch(/allowed\.version = candidate and allowed\.retired_at is null/);
  });

  test('server: recorded at sign-up only, locked against the client, accept_terms, rollback', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/terms-consent.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('TERMS CONSENT OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
