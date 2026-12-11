/**
 * v7.7 (spec 11.23, gap list A4, audit row 27): the terms consent box at sign-up.
 * The version names the drafts copied to legal/ (אפיוני, 5.12.2026). The server records it
 * (20261217140000_terms_consent.sql, not applied). Off by default: the drafts still need a lawyer
 * and Dolev, and the links need the published pages (termsUrl, rulesUrl).
 */
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { privacyPageCanShow } from '@/lib/privacy-text';

export const TERMS_VERSION = '2026-12-05-draft';

export type ConsentLinks = { terms: string; rules: string; privacy: string | null };

/** The box shows only with the flag on and both published links set. Never a dead link. */
export function termsConsentCanShow(
  enabled: boolean = PRODUCT_CONFIG.termsConsentEnabled,
  termsUrl: string = PRODUCT_CONFIG.termsUrl,
  rulesUrl: string = PRODUCT_CONFIG.rulesUrl,
): boolean {
  return enabled === true && termsUrl.trim().length > 0 && rulesUrl.trim().length > 0;
}

export function consentLinks(): ConsentLinks {
  return {
    terms: PRODUCT_CONFIG.termsUrl.trim(),
    rules: PRODUCT_CONFIG.rulesUrl.trim(),
    privacy: privacyPageCanShow(PRODUCT_CONFIG.privacyPageEnabled, PRODUCT_CONFIG.contactEmail) ? '/privacy' : null,
  };
}

export type AgreePart = { text: string; link: 'terms' | 'rules' | 'privacy' | null };

/** Splits age.agree ("...<u>terms</u>, <u>rules</u> ... <u>privacy</u>.") into text and the 3 links, in order. */
export function agreeParts(sentence: string): AgreePart[] {
  const order: AgreePart['link'][] = ['terms', 'rules', 'privacy'];
  const parts: AgreePart[] = [];
  let index = 0;
  for (const piece of sentence.split(/(<u>.*?<\/u>)/)) {
    if (!piece) continue;
    const match = /^<u>(.*)<\/u>$/.exec(piece);
    if (match) parts.push({ text: match[1], link: order[index++] ?? null });
    else parts.push({ text: piece, link: null });
  }
  return parts;
}

/** Sign-up metadata: the version only when the box was ticked while it was shown. */
export function termsMetadata(accepted: boolean, shown: boolean = termsConsentCanShow()): { terms_version?: string } {
  return shown && accepted ? { terms_version: TERMS_VERSION } : {};
}
