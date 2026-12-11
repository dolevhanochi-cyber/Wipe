/**
 * F06 / F11 (usability review 11.12): the three intro cards after the avatar step and the
 * one-time feed hint. Each is shown once per device; the marks live in localStorage on web and
 * in memory elsewhere (a native build shows them once per launch until it gets storage).
 */
const memory = new Map<string, string>();

export const INTRO_KEY = 'wipe.intro.v1';
export const FEED_HINT_KEY = 'wipe.feed-hint.v1';
export const INSTALL_CARD_KEY = 'wipe.install-card.v1';

function store(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // Private mode can throw on access.
  }
  return {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
  };
}

export function seen(key: string): boolean {
  try {
    return store().getItem(key) === '1';
  } catch {
    return memory.get(key) === '1';
  }
}

export function markSeen(key: string): void {
  memory.set(key, '1');
  try {
    store().setItem(key, '1');
  } catch {
    // Keep the in-memory mark.
  }
}

export function resetOnboardingForTests(): void {
  memory.clear();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(INTRO_KEY);
      window.localStorage.removeItem(FEED_HINT_KEY);
      window.localStorage.removeItem(INSTALL_CARD_KEY);
    }
  } catch {
    // ignore
  }
}

/** Where onboarding goes after the avatar step: the intro cards once, then the feed. */
export function afterAvatarPath(): '/intro' | '/' {
  return seen(INTRO_KEY) ? '/' : '/intro';
}

export type IntroCard = { title: string; body?: string };

/**
 * Card 1 onb.title/onb.sub, card 2 the 24-hour goal (only while the goals are the defaults the
 * copy names), card 3 onb.done_title with the onb.done_cta button.
 */
export function introCards(defaultGoals: boolean): IntroCard[] {
  const cards: IntroCard[] = [{ title: 'onb.title', body: 'onb.sub' }];
  if (defaultGoals) cards.push({ title: 'upload.you_have_24', body: 'upload.you_have_24_sub' });
  cards.push({ title: 'onb.done_title' });
  return cards;
}

/** The feed hint lines: swipe always, the reaction and wow lines only when those features are on. */
export function feedHintKeys(flags: { reactions: boolean; wow: boolean }): string[] {
  const keys = ['home.swipe_hint'];
  if (flags.reactions) keys.push('reaction.hint');
  if (flags.wow) keys.push('wow.hint');
  return keys;
}

/** home.swipe_hint carries a <br> for the design; on screen it is a line break. */
export function hintText(value: string): string {
  return value.replace(/<br\s*\/?>/gi, '\n');
}
