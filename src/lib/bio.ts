import { t } from '@/i18n';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

/**
 * v7.8a item 3: a short bio (decision 68, spec 11.35, handoff-bio-1212.md).
 * The server (20261218130000_profile_bio.sql, not applied) cleans and checks the same way; this file
 * lets the edit screen count and explain before anything is sent. Text only: no links, @ or # stay plain.
 */

export const BIO_MAX_GRAPHEMES = 150;
export const BIO_MAX_LINES = 3;

export function bioEnabled(flag: boolean = PRODUCT_CONFIG.bioEnabled): boolean {
  return flag === true;
}

/** Section 4: CRLF/CR to LF, control characters (not LF) out, 3+ newlines to 2, trimmed. Empty is null. */
export function cleanBio(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0001-\u0009\u000B-\u001F\u007F-\u009F\u0000]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > 0 ? text : null;
}

type Segmenter = { segment: (text: string) => Iterable<unknown> };

function segmenter(): Segmenter | null {
  const Intl_ = Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: string }) => Segmenter };
  return typeof Intl_.Segmenter === 'function' ? new Intl_.Segmenter(undefined, { granularity: 'grapheme' }) : null;
}

/** The same rule as private.bio_grapheme_count, for engines without Intl.Segmenter. */
function isExtend(cp: number): boolean {
  return (
    (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x483 && cp <= 0x489) || (cp >= 0x591 && cp <= 0x5bd) ||
    cp === 0x5bf || cp === 0x5c1 || cp === 0x5c2 || cp === 0x5c4 || cp === 0x5c5 || cp === 0x5c7 ||
    (cp >= 0x610 && cp <= 0x61a) || (cp >= 0x64b && cp <= 0x65f) || cp === 0x670 ||
    (cp >= 0x6d6 && cp <= 0x6dc) || (cp >= 0x6df && cp <= 0x6e4) || cp === 0x6e7 || cp === 0x6e8 ||
    (cp >= 0x6ea && cp <= 0x6ed) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
    cp === 0x200c || (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) || (cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0xe0020 && cp <= 0xe007f) ||
    (cp >= 0xe0100 && cp <= 0xe01ef)
  );
}

export function fallbackGraphemes(text: string): number {
  let n = 0;
  let joined = false;
  let flagOpen = false;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0x200d) {
      joined = n > 0;
      continue;
    }
    if (isExtend(cp) && n > 0) continue;
    if (joined) {
      joined = false;
      flagOpen = false;
      continue;
    }
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff) {
      if (flagOpen) {
        flagOpen = false;
        continue;
      }
      flagOpen = true;
      n += 1;
      continue;
    }
    flagOpen = false;
    n += 1;
  }
  return n;
}

/** Graphemes (Intl.Segmenter, granularity grapheme): 👨‍👩‍👧, 🇮🇱 and 👍🏽 are 1 each. */
export function bioGraphemes(text: string | null | undefined): number {
  if (!text) return 0;
  const seg = segmenter();
  if (!seg) return fallbackGraphemes(text);
  return Array.from(seg.segment(text)).length;
}

export type BioCheck = { clean: string | null; count: number; tooLong: boolean };

/** Counter and checks run on the cleaned text (section 4). More than 3 lines shows the length message. */
export function checkBio(raw: string): BioCheck {
  const clean = cleanBio(raw);
  const count = bioGraphemes(clean);
  const lines = clean ? clean.split('\n').length : 0;
  return { clean, count, tooLong: count > BIO_MAX_GRAPHEMES || lines > BIO_MAX_LINES };
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;

/** Section 6: the first strong character sets the direction (web also gets dir="auto"). */
export function bioDirection(text: string | null | undefined): 'rtl' | 'ltr' | null {
  if (!text) return null;
  for (const ch of text) {
    if (RTL.test(ch)) return 'rtl';
    if (LTR.test(ch)) return 'ltr';
  }
  return null;
}

/** For any HTML rendering (link previews, meta). React Native <Text> never parses HTML. */
export function escapeBioHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
}

export function bioErrorMessage(error: unknown): string {
  const text = `${(error as { code?: string })?.code ?? ''} ${(error as { message?: string })?.message ?? String(error)}`;
  if (text.includes('bio_too_long')) return t('profile.bio_too_long');
  return t('err.generic');
}

export async function loadOwnBio(userId: string): Promise<string | null> {
  if (!bioEnabled()) return null;
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { data, error } = await supabase.from('profiles').select('bio').eq('id', userId).maybeSingle();
  if (error) throw error;
  return ((data ?? {}) as { bio?: string | null }).bio ?? null;
}

/** Saves through public.set_bio (the server cleans and checks again). Returns the saved, cleaned bio. */
export async function saveBio(raw: string): Promise<{ ok: true; bio: string | null } | { ok: false; message: string }> {
  if (!bioEnabled()) return { ok: false, message: t('err.generic') };
  const checked = checkBio(raw);
  if (checked.tooLong) return { ok: false, message: t('profile.bio_too_long') };
  const supabase = getSupabase();
  if (!supabase) return { ok: false, message: configMessage(getSupabaseConfigStatus()) };
  const { data, error } = await supabase.rpc('set_bio', { value: checked.clean ?? '' });
  if (error) return { ok: false, message: bioErrorMessage(error) };
  return { ok: true, bio: (data as string | null) ?? null };
}

// One-shot note for the profile after a save from the edit screen ("הפרופיל נשמר").
let savedNote = false;
export function markProfileSaved(): void {
  savedNote = true;
}
export function takeProfileSaved(): boolean {
  const was = savedNote;
  savedNote = false;
  return was;
}
