const HUMAN_CHECK_HE = '\u05d1\u05d3\u05d9\u05e7\u05ea \u05d0\u05e0\u05d5\u05e9\u05d9\u05d5\u05ea';
const PUSH_HE = '\u05d4\u05ea\u05e8\u05d0\u05d5\u05ea \u05e4\u05d5\u05e9';
const PUSH_CLAUSE_HE =
  '. \u05d0\u05dd \u05d2\u05dd \u05d4\u05e1\u05db\u05de\u05ea\u05dd \u05dc\u05d4\u05ea\u05e8\u05d0\u05d5\u05ea \u05e4\u05d5\u05e9: \u05de\u05d6\u05d4\u05d4 \u05d4\u05d3\u05e4\u05d3\u05e4\u05df \u05d0\u05d5 \u05d4\u05de\u05db\u05e9\u05d9\u05e8 \u05e9\u05e0\u05d3\u05e8\u05e9 \u05db\u05d3\u05d9 \u05dc\u05e9\u05dc\u05d5\u05d7 \u05d0\u05dc\u05d9\u05db\u05dd \u05d4\u05d5\u05d3\u05e2\u05d4';
const PUSH_EXAMPLE_HE = ', \u05dc\u05de\u05e9\u05dc \u05dc\u05d4\u05ea\u05e8\u05d0\u05d5\u05ea \u05e4\u05d5\u05e9,';
const PUSH_CLAUSE_EN =
  '. If you also agree to push notifications: the browser or device identifier needed to send you a message';
const PUSH_EXAMPLE_EN = ', for example for push notifications,';

function isTurnstileLine(line: string): boolean {
  return /turnstile/i.test(line) || /human check \(if enabled\)/i.test(line) || line.includes(HUMAN_CHECK_HE);
}

function isPushBullet(line: string): boolean {
  return /^\s*-\s+\*\*/.test(line) && (line.includes(PUSH_HE) || /push notifications/i.test(line));
}

function stripPushClause(line: string): string {
  return line
    .replace(PUSH_CLAUSE_HE, '')
    .replace(PUSH_EXAMPLE_HE, '')
    .replace(PUSH_CLAUSE_EN, '')
    .replace(PUSH_EXAMPLE_EN, '');
}

/** The page stays off while there is no contact address, even if the flag is true. */
export function privacyPageCanShow(enabled: boolean, contactEmail: string): boolean {
  return enabled === true && contactEmail.trim().length > 0;
}

/** The source files stay complete. Lines for features that are off are omitted at render time. */
export function visiblePrivacyText(
  source: string,
  flags: { turnstile: boolean; push: boolean; contactEmail: string },
): string {
  const email = flags.contactEmail.trim();
  return source
    .split('\n')
    .filter((line) => {
      if (!flags.turnstile && isTurnstileLine(line)) return false;
      if (!flags.push && isPushBullet(line)) return false;
      return true;
    })
    .map((line) => (flags.push ? line : stripPushClause(line)))
    .map((line) => line.split('{contact_email}').join(email))
    .join('\n');
}
