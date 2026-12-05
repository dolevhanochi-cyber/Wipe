// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { privacyPageCanShow, visiblePrivacyText } from './privacy-text';

const root = join(__dirname, '../content');
const he = readFileSync(join(root, 'privacy-beta-he.md'), 'utf8');
const en = readFileSync(join(root, 'privacy-beta-en.md'), 'utf8');

describe('beta privacy text', () => {
  test('keeps the contact placeholder, points at /delete-account, and drops Turnstile and push while those flags are off', () => {
    const shown = visiblePrivacyText(he, { turnstile: false, push: false, contactEmail: '' });
    expect(he.split('\n')[1]).not.toContain('\u05d8\u05d9\u05d5\u05d8\u05d4');
    expect(he).toContain('{contact_email}');
    expect(he).toContain('/delete-account');
    expect(he).not.toContain('\u05db\u05ea\u05d5\u05d1\u05ea \u05d3\u05e3 \u05d4\u05de\u05d7\u05d9\u05e7\u05d4');
    expect(shown).not.toContain('{contact_email}');
    expect(shown).toContain('\u05d7\u05e1\u05d9\u05de\u05d5\u05ea');
    expect(shown).toContain('/delete-account');
    expect(he + en).not.toMatch(/weekly board|community rules|\u05dc\u05d5\u05d7 \u05e9\u05d1\u05d5\u05e2\u05d9|\u05db\u05dc\u05dc\u05d9 \u05d4\u05e7\u05d4\u05d9\u05dc\u05d4|\u05d2\u05d9\u05d1\u05d5\u05d9/i);
    expect(shown).not.toMatch(/turnstile/i);
    expect(shown).not.toContain('\u05d4\u05ea\u05e8\u05d0\u05d5\u05ea \u05e4\u05d5\u05e9');
    expect(shown).toContain('\u05d4\u05ea\u05e8\u05d0\u05d5\u05ea \u05d1\u05ea\u05d5\u05da \u05d4\u05d0\u05e4\u05dc\u05d9\u05e7\u05e6\u05d9\u05d4');
    expect(shown).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  });

  test('shows Turnstile and push when those flags are on, and keeps the English placeholders', () => {
    const shown = visiblePrivacyText(en, {
      turnstile: true,
      push: true,
      contactEmail: 'hello@wipe.test',
    });
    expect(en.split('\n')[1].toLowerCase()).not.toContain('draft');
    expect(shown).toContain('hello@wipe.test');
    expect(shown).not.toContain('{contact_email}');
    expect(shown).toContain('Who blocked whom');
    expect(shown).toContain('/delete-account');
    expect(shown).not.toContain('[WEBSITE DELETION URL — TBD]');
    expect(shown).toMatch(/Turnstile/);
    expect(shown).toContain('Push notifications');
    const hidden = visiblePrivacyText(en, { turnstile: false, push: false, contactEmail: '' });
    expect(hidden).not.toMatch(/Turnstile/);
    expect(hidden).not.toMatch(/push notifications/i);
    expect(hidden).toContain('In-app notifications');
  });

  test('an empty contact address keeps the page off even when the flag is on', () => {
    expect(privacyPageCanShow(true, '')).toBe(false);
    expect(privacyPageCanShow(true, '  ')).toBe(false);
    expect(privacyPageCanShow(false, 'hello@wipe.test')).toBe(false);
    expect(privacyPageCanShow(true, 'hello@wipe.test')).toBe(true);
    const screen = readFileSync(join(__dirname, '../app/privacy.tsx'), 'utf8');
    expect(screen).toContain('privacyPageCanShow');
    expect(screen).toContain('return <Redirect');
  });
});
